// Everything interactive on the site. Each part checks that its elements exist, so one script serves every page.
const $ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => r.querySelector<T & HTMLElement>(s);
const $$ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => [...r.querySelectorAll<T & HTMLElement>(s)];
const store = {
  get(k: string) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k: string, v: string) { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
};
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/* theme: dark unless the visitor picked light */
const root = document.documentElement;
const themeBtn = $('#themeBtn');
const paintTheme = () => {
  const light = root.dataset.theme === 'light';
  themeBtn?.setAttribute('aria-label', light ? 'Switch to dark theme' : 'Switch to light theme');
  if (themeBtn) themeBtn.title = themeBtn.getAttribute('aria-label')!;
  const m = $<HTMLMetaElement>('meta[name=theme-color]');
  if (m) m.content = light ? '#f6f7f9' : '#0e1012';
};
const swapTheme = () => {
  const light = root.dataset.theme !== 'light';
  root.dataset.theme = light ? 'light' : 'dark';
  store.set('dd-theme', light ? 'light' : 'dark');
  paintTheme();
};
// Fade between themes: a view transition where the browser has them, else a short colour transition on every element.
themeBtn?.addEventListener('click', () => {
  if (reduced()) return swapTheme();
  if ('startViewTransition' in document) {
    root.classList.add('theme-fade');
    document.startViewTransition(swapTheme).finished.finally(() => root.classList.remove('theme-fade'));
  } else {
    root.classList.add('theme-fade', 'theme-fade-css');
    swapTheme();
    setTimeout(() => root.classList.remove('theme-fade', 'theme-fade-css'), 400);
  }
});
paintTheme();

/* phone menu */
const nav = $('#nav'), menuBtn = $('#menuBtn');
const closeMenu = () => { nav?.classList.remove('open'); menuBtn?.setAttribute('aria-expanded', 'false'); };
menuBtn?.addEventListener('click', () => {
  const open = !nav!.classList.contains('open');
  nav!.classList.toggle('open', open);
  menuBtn.setAttribute('aria-expanded', String(open));
});

/* announcement, remembered per visitor (an inline script in <head> hides it before the first paint if it was dismissed) */
const ann = $('#ann');
$('#annX')?.addEventListener('click', () => { ann!.hidden = true; store.set('dd-ann', ann!.dataset.id!); });

/* cookie choice for Google Analytics. Shown once to visitors whose time zone is in Europe (the static site can't look up a
   country; Google applies the regional default itself). The privacy page's #consentReset shows it again for anyone. */
const consent = $('#consent');
if (consent) {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  const european = /^Europe\//.test(tz) || /^Atlantic\/(Canary|Madeira|Azores|Faroe|Reykjavik)$/.test(tz);
  const choose = (v: 'granted' | 'denied') => {
    store.set('dd-consent', v);
    (window as any).gtag?.('consent', 'update', { analytics_storage: v });
    consent.hidden = true;
  };
  if (european && !store.get('dd-consent')) consent.hidden = false;
  $('#consentYes')?.addEventListener('click', () => choose('granted'));
  $('#consentNo')?.addEventListener('click', () => choose('denied'));
  $('#consentReset')?.addEventListener('click', () => { consent.hidden = false; $('#consentYes')?.focus(); });
}

/* back to top */
const toTop = $('#toTop');
const topBar = $('header.top');
const onScroll = () => { toTop?.classList.toggle('show', scrollY > 900); topBar?.classList.toggle('scrolled', scrollY > 8); };
addEventListener('scroll', onScroll, { passive: true });
onScroll();
toTop?.addEventListener('click', () => { scrollTo({ top: 0, behavior: reduced() ? 'auto' : 'smooth' }); $('#main')?.focus({ preventScroll: true }); });

/* sticky Get it on Fab bar on product pages */
const fabbar = $('#fabbar'), heroBtns = $('#heroBtns');
if (fabbar && heroBtns) {
  const links = $$('a', fabbar);
  const set = (show: boolean) => {
    fabbar.classList.toggle('show', show);
    document.body.classList.toggle('hasbar', show);
    fabbar.setAttribute('aria-hidden', String(!show));
    links.forEach((a) => (show ? a.removeAttribute('tabindex') : a.setAttribute('tabindex', '-1')));
  };
  set(false);
  new IntersectionObserver(([e]) => set(!e.isIntersecting && e.boundingClientRect.top < 0)).observe(heroBtns);
}

/* product filter chips */
const chips = $$('[data-filter]');
chips.forEach((c) => c.addEventListener('click', () => {
  const v = c.dataset.filter!;
  chips.forEach((x) => x.setAttribute('aria-pressed', String(x === c)));
  $$('[data-cats]').forEach((card) => {
    const hide = v !== 'All' && !card.dataset.cats!.split('|').includes(v);
    if (!hide && card.hidden) { card.classList.remove('shown'); void card.offsetWidth; card.classList.add('shown'); }
    card.hidden = hide;
  });
}));

/* docs plugin switcher and support mail picker */
$$<HTMLSelectElement>('select[data-go]').forEach((s) => s.addEventListener('change', () => { location.href = s.value; }));
const supSel = $<HTMLSelectElement>('#supSel'), supMail = $<HTMLAnchorElement>('#supMail');
supSel?.addEventListener('change', () => { supMail!.href = supSel.value; });

/* code copy buttons */
$$('main pre').forEach((pre) => {
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'copy'; b.textContent = 'Copy';
  b.addEventListener('click', async () => {
    const text = (pre.querySelector('code') || pre).textContent || '';
    try { await navigator.clipboard.writeText(text.trim()); b.textContent = 'Copied'; }
    catch { b.textContent = 'Select and copy'; }
    setTimeout(() => (b.textContent = 'Copy'), 1500);
  });
  pre.append(b);
});

/* heading links in docs and posts */
$$('.doc h2[id], .doc h3[id], .art h2[id], .art h3[id]').forEach((h) => {
  h.classList.add('hl');
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'anchor'; b.textContent = '#';
  b.setAttribute('aria-label', 'Copy link to ' + h.textContent);
  b.addEventListener('click', () => {
    const url = location.origin + location.pathname + '#' + h.id;
    history.replaceState(null, '', '#' + h.id);
    navigator.clipboard?.writeText(url).catch(() => {});
    b.textContent = 'Copied'; setTimeout(() => (b.textContent = '#'), 1400);
  });
  h.append(b);
});

/* images in posts open full size in the screenshot viewer below */
$$<HTMLImageElement>('.art img').forEach((img) => {
  img.dataset.full = img.currentSrc || img.src;
  img.dataset.title = img.alt;
  img.dataset.sub = 'Image';
  img.tabIndex = 0;
  img.setAttribute('role', 'button');
  img.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); img.click(); } });
});

/* screenshot viewer */
const lb = $('#lb'), lbi = $<HTMLImageElement>('#lbi'), lbc = $('#lbc');
let shots: HTMLElement[] = [], at = 0, from: HTMLElement | null = null;
const show = () => {
  const s = shots[at];
  if (!lb!.hidden && !reduced() && lbi!.src !== new URL(s.dataset.full!, location.href).href) {
    lbi!.classList.add('swap');
    const next = new Image();
    next.onload = next.onerror = () => { lbi!.src = s.dataset.full!; lbi!.classList.remove('swap'); };
    next.src = s.dataset.full!;
  } else lbi!.src = s.dataset.full!;
  lbi!.alt = s.dataset.title || '';
  lbc!.innerHTML = `${esc(s.dataset.title || '')}<span>${esc(s.dataset.sub || '')} · ${at + 1} of ${shots.length}</span>`;
};
const close = () => { lb!.hidden = true; from?.focus(); };
const step = (d: number) => { at = (at + d + shots.length) % shots.length; show(); };
document.addEventListener('click', (e) => {
  const s = (e.target as Element).closest<HTMLElement>('[data-full]');
  if (!s || !lb) return;
  shots = $$('[data-full]', s.closest('[data-gallery]') || document).filter((x, i, a) => a.findIndex((y) => y.dataset.full === x.dataset.full) === i);
  at = Math.max(0, shots.findIndex((x) => x.dataset.full === s.dataset.full));
  from = s; show(); lb.hidden = false; $('.lbx', lb)!.focus();
});
$('.lbx', lb || document)?.addEventListener('click', close);
$('.lbp', lb || document)?.addEventListener('click', () => step(-1));
$('.lbn', lb || document)?.addEventListener('click', () => step(1));
lb?.addEventListener('click', (e) => { if (e.target === lb) close(); });
let tx: number | null = null;
lb?.addEventListener('touchstart', (e) => { tx = e.touches[0].clientX; }, { passive: true });
lb?.addEventListener('touchend', (e) => {
  if (tx === null) return;
  const dx = e.changedTouches[0].clientX - tx;
  if (Math.abs(dx) > 40) step(dx < 0 ? 1 : -1);
  tx = null;
});

/* search (Pagefind index, built after astro build) */
const sx = $('#sx'), sxq = $<HTMLInputElement>('#sxq'), sxr = $('#sxr');
let pagefind: any = null, sxFrom: Element | null = null, seq = 0;
async function loadPagefind() {
  if (pagefind) return pagefind;
  try {
    const path = '/pagefind/pagefind.js';
    pagefind = await import(/* @vite-ignore */ path);
    await pagefind.options?.({ excerptLength: 22 });
  } catch { pagefind = false; }
  return pagefind;
}
async function runSearch() {
  const q = sxq!.value.trim(), my = ++seq;
  if (!q) { sxr!.innerHTML = '<p class="empty">Try <b>late join</b>, <b>Steam AppID</b>, <b>PDB</b>, <b>LFS lock</b> or <b>teleport</b>.</p>'; return; }
  const pf = await loadPagefind();
  if (!pf) { sxr!.innerHTML = '<p class="empty">Search works on the built site (npm run build, then npm run preview).</p>'; return; }
  const res = await pf.debouncedSearch(q, {}, 120);
  if (my !== seq || res === null) return;
  const data = await Promise.all(res.results.slice(0, 14).map((r: any) => r.data()));
  if (my !== seq) return;
  if (!data.length) { sxr!.innerHTML = `<p class="empty">Nothing found for “${esc(q)}”. Try fewer words, or <a class="link" style="display:inline;padding:0" href="/support/">ask support</a>.</p>`; return; }
  const groups = ['Plugins', 'Docs', 'Posts', 'Pages'];
  sxr!.innerHTML = groups.map((g) => {
    const items = data.filter((d: any) => (d.meta.type || 'Pages') === g);
    if (!items.length) return '';
    return `<h3>${g}</h3>` + items.map((d: any) =>
      `<a href="${d.url}"><b>${esc(d.meta.title || '')}</b><small>${d.meta.sub ? esc(d.meta.sub) + ' · ' : ''}${d.excerpt}</small></a>`).join('');
  }).join('');
}
function openSearch() { sxFrom = document.activeElement; sx!.hidden = false; sxq!.value = ''; runSearch(); sxq!.focus(); loadPagefind(); }
function closeSearch() { sx!.hidden = true; (sxFrom as HTMLElement | null)?.focus?.(); }
$('#sxBtn')?.addEventListener('click', openSearch);
$$('[data-open-search]').forEach((b) => b.addEventListener('click', openSearch));
sxq?.addEventListener('input', runSearch);
sx?.addEventListener('click', (e) => { if (e.target === sx) closeSearch(); });
sx?.addEventListener('keydown', (e) => {
  const items = $$('a', sxr!), i = items.indexOf(document.activeElement as HTMLElement);
  if (e.key === 'ArrowDown') { e.preventDefault(); (items[i + 1] || items[0])?.focus(); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); if (i <= 0) sxq!.focus(); else items[i - 1].focus(); }
  else if (e.key === 'Enter' && document.activeElement === sxq && items[0]) { e.preventDefault(); items[0].click(); }
});
if (/Mac|iPhone|iPad/.test(navigator.platform)) { const k = $('#sxBtn kbd'); if (k) k.textContent = '⌘ K'; }

/* keyboard */
document.addEventListener('keydown', (e) => {
  if (lb && !lb.hidden) {
    if (e.key === 'Escape') close(); else if (e.key === 'ArrowRight') step(1); else if (e.key === 'ArrowLeft') step(-1);
    return;
  }
  if (sx && !sx.hidden) { if (e.key === 'Escape') closeSearch(); return; }
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement as HTMLElement)?.tagName || '');
  if ((e.key === 'k' && (e.ctrlKey || e.metaKey)) || (e.key === '/' && !typing)) { e.preventDefault(); openSearch(); }
  if (e.key === 'Escape') closeMenu();
});

/* scroll reveal: blocks below the first screen fade up as they come into view. Blocks already on screen are left alone. */
if (!reduced() && 'IntersectionObserver' in window) {
  const sel = '.prods > .card, .probs > a, .soon > .box, .posts > .post, .feat > div, .grp > *, .gal figure, .dl > .box, .rgrid > *, .wn > .box, .two > *, .sec, .art > h2, .art > pre, .art > table, .art > p > img, .ctab, .log > li';
  const pending = new Set<HTMLElement>();
  const reveal = (el: HTMLElement) => {
    if (!pending.delete(el)) return;
    io.unobserve(el);
    el.classList.add('rv-in');
    el.classList.remove('rv-wait');
    setTimeout(() => { el.classList.remove('rv-in'); el.style.removeProperty('--d'); }, 1200);
  };
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) reveal(e.target as HTMLElement); }), { rootMargin: '0px 0px -8% 0px' });
  const fold = innerHeight;
  const seen = new Map<Element | null, number>();
  $$(sel, $('#main') || document).concat($$('.foot > div')).forEach((el) => {
    if (el.getBoundingClientRect().top < fold) return;
    const n = seen.get(el.parentElement) || 0;
    seen.set(el.parentElement, n + 1);
    el.style.setProperty('--d', `${Math.min(n % 6, 5) * 60}ms`);
    el.classList.add('rv-wait');
    pending.add(el);
    io.observe(el);
  });
  // A jump (contents link, End key, fast fling) can carry a block past the screen without the observer seeing it.
  // Anything that is now above the bottom of the screen is shown.
  let queued = false;
  const sweep = () => {
    queued = false;
    pending.forEach((el) => { if (el.getBoundingClientRect().top < innerHeight) reveal(el); });
    if (!pending.size) removeEventListener('scroll', onSweep);
  };
  const onSweep = () => { if (!queued) { queued = true; setTimeout(sweep, 80); } };
  if (pending.size) addEventListener('scroll', onSweep, { passive: true });
  addEventListener('hashchange', sweep);
}
