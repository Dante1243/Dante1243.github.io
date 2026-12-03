// Copies each plugin's store text, user guide, changelog and images from its repo in D:\Marketplace into the site.
// Run on this PC after a release: npm run sync   (add --force to redo every image)
// Writes src/data/plugins/<slug>.json, src/data/soon.json and src/assets/plugins/<slug>/*. Never copies source code.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { parse } from 'node-html-parser';
import { PLUGINS, SOON } from './plugins.config.mjs';

const SITE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ROOT = path.resolve(SITE_DIR, '..');
const DATA = path.join(SITE_DIR, 'src', 'data', 'plugins');
const ASSETS = path.join(SITE_DIR, 'src', 'assets', 'plugins');
const FORCE = process.argv.includes('--force');
const warnings = [];
const warn = (m) => warnings.push(m);

const read = (p) => fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, '');
const firstExisting = (...ps) => ps.find((p) => p && fs.existsSync(p)) || null;
const slugify = (s) => s.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const escHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const decode = (s) => parse(`<p>${s}</p>`).text;
const mdInline = (s) =>
  escHtml(s.trim())
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, '<a href="$2">$1</a>');
const mdPlain = (s) => s.replace(/\*\*(.+?)\*\*/g, '$1').replace(/`([^`]+)`/g, '$1').trim();

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (!/^(Intermediate|Binaries|Saved|Source|Content)$/.test(e.name)) walk(p, out); }
    else out.push(p);
  }
  return out;
}

function findUplugin(repo) {
  const files = walk(path.join(ROOT, repo, 'HostProject', 'Plugins')).filter((f) => f.endsWith('.uplugin'));
  const parsed = files.map((f) => ({ f, j: JSON.parse(read(f)) }));
  return parsed.find((x) => path.basename(x.f, '.uplugin') === repo) || parsed.find((x) => x.j.FabURL) || parsed[0] || null;
}

// ---------- Listing.md ----------
function mdSections(text) {
  const map = new Map();
  let cur = null;
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^## (.+)$/);
    if (m) { cur = m[1].trim(); map.set(cur, []); continue; }
    if (cur) map.get(cur).push(line);
  }
  return map;
}
const section = (map, prefix) => [...map.entries()].find(([k]) => k.startsWith(prefix))?.[1] || [];

function blocks(lines) {
  const out = [];
  let para = null, list = null, prevBlank = true;
  for (const raw of lines) {
    const line = raw.trimEnd();
    if (!line) { if (para !== null) { out.push({ t: 'p', s: para }); para = null; } prevBlank = true; continue; }
    let m;
    if ((m = line.match(/^- (.*)$/))) {
      if (para !== null) { out.push({ t: 'p', s: para }); para = null; }
      if (!list || prevBlank) { list = { t: 'ul', items: [] }; out.push(list); }
      list.items.push(m[1]); prevBlank = false; continue;
    }
    if ((m = line.match(/^\s+- (.*)$/)) && list) { list.items[list.items.length - 1] += '; ' + m[1]; continue; }
    if (list && !prevBlank && para === null && !line.startsWith('**')) { list.items[list.items.length - 1] += ' ' + line.trim(); continue; }
    list = null;
    para = para === null ? line.trim() : para + ' ' + line.trim();
    prevBlank = false;
  }
  if (para !== null) out.push({ t: 'p', s: para });
  return out;
}

function splitFeature(item) {
  const m = item.match(/^\*\*(.+?)\*\*\s*(.*)$/);
  if (!m) return { h: '', p: mdInline(item) };
  let rest = m[2].trim().replace(/^[-:\u2013\u2014]\s*/, '');
  if (rest.startsWith(',')) rest = rest.slice(1).trim();
  if (/^[a-z]/.test(rest)) rest = rest[0].toUpperCase() + rest.slice(1);
  return { h: escHtml(m[1].trim().replace(/:$/, '')), p: mdInline(rest) };
}

function parseListing(file) {
  const map = mdSections(read(file));
  const title = (section(map, 'Title').find((l) => l.trim()) || '').replace(/\*\*/g, '').trim();
  const short = section(map, 'Short description').filter((l) => l.trim()).map((l) => l.trim()).join(' ');
  const intro = [], features = [], groups = [];
  let setup = '', head = null;
  for (const b of blocks(section(map, 'Description'))) {
    if (b.t === 'p') {
      if (/^\*\*[^*]+\*\*$/.test(b.s)) { head = b.s.replace(/\*\*/g, ''); continue; }
      if (/^\*\*[^*]*(set ?up|setup)[^*]*\*\*/i.test(b.s) || /^\*\*Enable the plugin/.test(b.s)) { setup = mdInline(b.s); continue; }
      intro.push(mdInline(b.s)); continue;
    }
    if (head) { groups.push({ h: escHtml(head), items: b.items.map(mdInline) }); head = null; }
    else features.push(...b.items.map(splitFeature));
  }
  const tech = [];
  for (const l of section(map, 'Technical')) {
    const m = l.match(/^- ([^:]+):\s*(.+)$/);
    if (!m) continue;
    const k = m[1].trim();
    if (/^(Features|Documentation|Support|Example project)$/.test(k)) continue;
    tech.push([escHtml(k), mdInline(m[2].replace(/\s*\((one zip|Decided)[^)]*\)/g, ''))]);
  }
  const faq = [];
  let q = null, a = '';
  for (const l of section(map, 'FAQ')) {
    const m = l.match(/^\*\*(.+)\*\*\s*$/);
    if (m) { if (q) faq.push([q, mdInline(a)]); q = escHtml(m[1]); a = ''; continue; }
    if (q && l.trim()) a += ' ' + l.trim();
  }
  if (q) faq.push([q, mdInline(a)]);
  return { storeTitle: title, short, shortHtml: mdInline(short), intro, features, groups, setup, tech, faq };
}

// ---------- UserGuide.html ----------
function processFragment(html) {
  const root = parse(html);
  const used = new Map(), headings = [];
  for (const h of root.querySelectorAll('h3')) {
    let id = slugify(h.text) || 'section';
    const n = used.get(id) || 0;
    used.set(id, n + 1);
    if (n) id += '-' + (n + 1);
    h.setAttribute('id', id);
    headings.push({ id, text: h.text.trim() });
  }
  for (const t of root.querySelectorAll('table')) {
    if (t.parentNode?.getAttribute?.('class') === 'scroll') continue;
    t.replaceWith(`<div class="scroll">${t.toString()}</div>`);
  }
  for (const a of root.querySelectorAll('a[href]')) {
    if (/docs\.google\.com/.test(a.getAttribute('href'))) warn(`guide links to Google Docs: ${a.getAttribute('href')}`);
  }
  return { html: root.toString().trim(), headings };
}

function parseGuide(file) {
  const html = read(file);
  let body = (html.match(/<body[^>]*>([\s\S]*)<\/body>/) || [, html])[1].replace(/<!--[\s\S]*?-->/g, '');
  const parts = body.split(/(?=<h2[^>]*>)/);
  const intro = parts[0].replace(/<h1[^>]*>[\s\S]*?<\/h1>/, '').replace(/<p class="muted">[\s\S]*?<\/p>/, '').trim();
  const docs = [], log = [];
  for (const p of parts.slice(1)) {
    const m = p.match(/^<h2[^>]*>([\s\S]*?)<\/h2>([\s\S]*)$/);
    if (!m) continue;
    const title = decode(m[1].replace(/<[^>]+>/g, '')).trim().replace(/^\d+\.\s*/, '');
    if (title === 'Contents') continue;
    const content = m[2].trim();
    if (title === 'Changelog') {
      for (const v of content.matchAll(/<h3[^>]*>([\s\S]*?)<\/h3>([\s\S]*?)(?=<h3|$)/g)) {
        log.push({ v: v[1].replace(/<[^>]+>/g, '').trim().replace(/^v/, '').replace(/\s*\(.*$/, ''), html: v[2].trim() });
      }
    }
    const frag = processFragment(content);
    const firstP = parse(content).querySelector('p');
    docs.push({ id: slugify(title), title, html: frag.html, headings: frag.headings, summary: firstP ? firstP.text.replace(/\s+/g, ' ').trim() : '' });
  }
  return { intro: processFragment(intro).html, docs, log };
}

// Date a version first appeared in the .uplugin, from git history (the repo has no release tags).
function versionDate(repoDir, upluginFile, version) {
  const rel = path.relative(repoDir, upluginFile).replace(/\\/g, '/');
  const re = `"VersionName"[[:space:]]*:[[:space:]]*"${version.replace(/\./g, '\\.')}"`;
  try {
    const out = execFileSync('git', ['-C', repoDir, 'log', '--format=%cs', '-G', re, '--', rel], { encoding: 'utf8' }).trim().split('\n').filter(Boolean);
    return out.length ? out[out.length - 1] : null;
  } catch { return null; }
}

// ---------- images ----------
async function image(src, dst, width, format) {
  if (!src || !fs.existsSync(src)) { warn(`missing image ${src}`); return null; }
  if (!FORCE && fs.existsSync(dst) && fs.statSync(dst).mtimeMs >= fs.statSync(src).mtimeMs) return path.basename(dst);
  let img = sharp(src).resize({ width, withoutEnlargement: true });
  img = format === 'png' ? img.png({ compressionLevel: 9 }) : img.webp({ quality: 86 });
  await img.toFile(dst);
  return path.basename(dst);
}

// ---------- main ----------
fs.mkdirSync(DATA, { recursive: true });
fs.mkdirSync(ASSETS, { recursive: true });
const keep = new Set();
let order = 0;
for (const cfg of PLUGINS) {
  const repoDir = path.join(ROOT, cfg.repo);
  const up = findUplugin(cfg.repo);
  if (!up) { warn(`${cfg.repo}: no .uplugin found, skipped`); continue; }
  const ljFile = firstExisting(path.join(repoDir, 'Docs/Fab/listing.json'), path.join(repoDir, 'Docs/listing.json'));
  const lj = ljFile ? JSON.parse(read(ljFile)) : null;
  const lmFile = firstExisting(path.join(repoDir, 'Docs/Fab/Listing.md'), path.join(repoDir, 'Docs/Listing.md'), path.join(repoDir, 'Docs/FabListing.md'));
  const ugFile = firstExisting(path.join(repoDir, 'Docs/Fab/UserGuide.html'), path.join(repoDir, 'Docs/UserGuide.html'));
  const media = firstExisting(path.join(repoDir, 'Docs/Fab/Media'), path.join(repoDir, 'Docs/Media'));
  if (!lj) warn(`${cfg.repo}: no listing.json, engine versions and platforms read from the listing text`);
  if (!lmFile || !ugFile || !media) { warn(`${cfg.repo}: missing listing, guide or media, skipped`); continue; }

  const listing = parseListing(lmFile);
  const guide = parseGuide(ugFile);
  const techMap = Object.fromEntries(listing.tech.map(([k, v]) => [k, v]));
  const engines = lj?.plugin?.engineVersions || [...String(techMap['Supported engine versions'] || '').matchAll(/5\.\d/g)].map((m) => m[0]);
  const plats = lj?.plugin?.platforms || (() => {
    const d = String(techMap['Supported development platforms'] || ''), x = [];
    if (/Win/.test(d)) x.push('Win64'); if (/mac/i.test(d)) x.push('Mac'); if (/Linux/.test(d)) x.push('Linux');
    return x;
  })();
  const types = (up.j.Modules || []).map((m) => m.Type);
  const kind = lj?.plugin?.kind || (types.some((t) => /Runtime/.test(t)) ? (types.some((t) => /Editor/.test(t)) ? 'both' : 'runtime') : 'editor');
  // The web listing id lives in plugins.config.mjs: the .uplugin FabURL holds the launcher's product id, which 404s on fab.com.
  const fabId = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(cfg.fab || '') ? cfg.fab : '';
  if (!fabId) warn(`${cfg.repo}: no fab listing id in scripts/plugins.config.mjs, so its "Get it on Fab" links will be empty`);

  const dir = path.join(ASSETS, cfg.slug);
  fs.mkdirSync(dir, { recursive: true });
  const out = path.join(media, 'out');
  const capFile = path.join(media, 'captions.json');
  const caps = fs.existsSync(capFile) ? Object.fromEntries(JSON.parse(read(capFile)).map((c) => [c.file, c])) : {};
  await image(path.join(out, 'Thumbnail.png'), path.join(dir, 'thumb.webp'), 1600);
  await image(path.join(out, 'Icon1024.png'), path.join(dir, 'icon.png'), 256, 'png');
  const gallery = [];
  for (const f of fs.readdirSync(out).filter((f) => /^\d\d_.*\.png$/.test(f)).sort()) {
    const name = f.replace(/\.png$/, '.webp');
    await image(path.join(out, f), path.join(dir, name), 1600);
    gallery.push({ file: name, title: caps[f]?.title || '', sub: caps[f]?.subtitle || '' });
  }
  // remove images that are no longer in the repo
  const wanted = new Set(['thumb.webp', 'icon.png', ...gallery.map((g) => g.file)]);
  for (const f of fs.readdirSync(dir)) if (!wanted.has(f)) fs.rmSync(path.join(dir, f));

  // Extra images for the blog posts: Media/out/extras/NN_name.png -> src/assets/blog/<slug>/NN_name.webp.
  // Kept apart from the gallery folder above, so they never show on the product page.
  const extrasIn = path.join(out, 'extras');
  const extrasOut = path.join(SITE_DIR, 'src', 'assets', 'blog', cfg.slug);
  if (fs.existsSync(extrasIn)) {
    fs.mkdirSync(extrasOut, { recursive: true });
    const names = [];
    for (const f of fs.readdirSync(extrasIn).filter((f) => /^\d\d_.*\.png$/.test(f)).sort()) {
      names.push(await image(path.join(extrasIn, f), path.join(extrasOut, f.replace(/\.png$/, '.webp')), 1600));
    }
    for (const f of fs.readdirSync(extrasOut)) if (!names.includes(f)) fs.rmSync(path.join(extrasOut, f));
  }

  const log = guide.log.map((l) => ({ ...l, date: versionDate(repoDir, up.f, l.v) }));
  const data = {
    order: order++, slug: cfg.slug, status: cfg.status, cats: cfg.cats, rel: cfg.rel, problem: cfg.problem,
    name: up.j.FriendlyName.split(':')[0].trim(), version: up.j.VersionName,
    fab: fabId ? `https://www.fab.com/listings/${fabId}` : '',
    color: cfg.color || lj?.colors?.primary || '#5B8CFF',
    kind, engines, plats,
    pitch: lj?.plugin?.pitch || mdPlain(listing.short),
    ...listing, gallery,
    guideIntro: guide.intro, docs: guide.docs, log,
    source: cfg.repo,
  };
  fs.writeFileSync(path.join(DATA, `${cfg.slug}.json`), JSON.stringify(data, null, 1));
  keep.add(`${cfg.slug}.json`);
  console.log(`${data.name.padEnd(28)} v${String(data.version).padEnd(6)} ${String(listing.features.length).padStart(2)} features ${String(listing.faq.length).padStart(2)} faq ${String(guide.docs.length).padStart(2)} docs ${String(gallery.length).padStart(2)} images  ${log.map((l) => `${l.v}@${l.date || '?'}`).join(' ')}`);
}
for (const f of fs.readdirSync(DATA)) if (!keep.has(f)) fs.rmSync(path.join(DATA, f));

const soon = SOON.map((r) => findUplugin(r)).filter(Boolean).map((u) => ({ name: u.j.FriendlyName, desc: u.j.Description }));
fs.writeFileSync(path.join(SITE_DIR, 'src', 'data', 'soon.json'), JSON.stringify(soon, null, 1));
for (const w of new Set(warnings)) console.warn('warning: ' + w);
