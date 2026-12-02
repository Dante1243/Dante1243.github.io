// After a build: checks every internal link and image in dist/ points at a file that exists. Exits 1 on a broken link.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');
if (!fs.existsSync(dist)) { console.error('No dist/ folder: run npm run build first.'); process.exit(1); }
const files = [];
(function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); e.isDirectory() ? walk(p) : files.push(p); } })(dist);
const html = files.filter((f) => f.endsWith('.html'));
const exists = (url) => {
  const clean = decodeURIComponent(url.split('#')[0].split('?')[0]);
  const p = path.join(dist, clean);
  return fs.existsSync(p) && (fs.statSync(p).isFile() || fs.existsSync(path.join(p, 'index.html')));
};
const ids = (file) => new Set([...fs.readFileSync(file, 'utf8').matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
const broken = [];
let count = 0;
for (const f of html) {
  const src = fs.readFileSync(f, 'utf8');
  const page = '/' + path.relative(dist, f).replace(/\\/g, '/').replace(/index\.html$/, '');
  for (const m of src.matchAll(/\s(?:href|src)="([^"]+)"/g)) {
    const u = m[1];
    if (/^(https?:|mailto:|data:|\/\/|javascript:)/.test(u)) continue;
    count++;
    if (u.startsWith('#')) { if (u.length > 1 && !ids(f).has(u.slice(1))) broken.push(`${page} -> ${u}`); continue; }
    const abs = u.startsWith('/') ? u : new URL(u, 'http://x' + page).pathname;
    if (!exists(abs)) { broken.push(`${page} -> ${u}`); continue; }
    const hash = u.split('#')[1];
    if (hash) {
      const target = path.join(dist, decodeURIComponent(abs.split('#')[0]), abs.endsWith('.html') ? '' : 'index.html');
      if (fs.existsSync(target) && !ids(target).has(hash)) broken.push(`${page} -> ${u} (no such anchor)`);
    }
  }
}
console.log(`${html.length} pages, ${count} internal links checked, ${broken.length} broken`);
for (const b of [...new Set(broken)].slice(0, 50)) console.log('  ' + b);
process.exit(broken.length ? 1 : 0);
