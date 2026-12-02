import type { ImageMetadata } from 'astro';
import soonData from '../data/soon.json';
import { SITE } from '../site.config.mjs';

export interface DocSection { id: string; title: string; html: string; headings: { id: string; text: string }[]; summary: string }
export interface Plugin {
  order: number; slug: string; status: 'live' | 'pending'; cats: string[]; rel: string[]; problem: string;
  name: string; version: string; fab: string; color: string; kind: 'editor' | 'runtime' | 'both';
  engines: string[]; plats: string[]; pitch: string; storeTitle: string; short: string; shortHtml: string;
  intro: string[]; features: { h: string; p: string }[]; groups: { h: string; items: string[] }[]; setup: string;
  tech: [string, string][]; faq: [string, string][]; gallery: { file: string; title: string; sub: string }[];
  guideIntro: string; docs: DocSection[]; log: { v: string; html: string; date: string | null }[]; source: string;
}

const files = import.meta.glob<{ default: Plugin }>('../data/plugins/*.json', { eager: true });
const images = import.meta.glob<{ default: ImageMetadata }>('../assets/plugins/*/*.{webp,png}', { eager: true });

export const ALL: Plugin[] = Object.values(files).map((m) => m.default).sort((a, b) => a.order - b.order);
export const LIVE = ALL.filter((p) => p.status === 'live');
export const PENDING = ALL.filter((p) => p.status !== 'live');
export const SOON: { name: string; desc: string }[] = soonData;
export const CATS = [...new Set(LIVE.flatMap((p) => p.cats))];

export const bySlug = (s: string) => LIVE.find((p) => p.slug === s);
export const img = (p: Plugin, file: string): ImageMetadata => {
  const m = images[`../assets/plugins/${p.slug}/${file}`];
  if (!m) throw new Error(`Missing image ${p.slug}/${file}: run npm run sync`);
  return m.default;
};

export const KIND = { editor: 'Editor only', runtime: 'Runtime', both: 'Editor + Runtime' } as const;
export const range = (p: Plugin) => (p.engines.length ? `UE ${p.engines[0]} to ${p.engines[p.engines.length - 1]}` : '');
export const platforms = (p: Plugin) => p.plats.map((x) => (x === 'Win64' ? 'Windows' : x)).join(', ');
export const quickStart = (p: Plugin) => p.docs.find((d) => d.id === 'quick-start') || p.docs[1] || p.docs[0];
export const troubleshooting = (p: Plugin) => p.docs.find((d) => d.id.startsWith('troubleshooting'));

/** Plain-text sentence trimmed for a meta description. */
export function clip(s: string, n = 158) {
  const t = s.replace(/\s+/g, ' ').trim();
  if (t.length <= n) return t;
  const cut = t.slice(0, n);
  return cut.slice(0, cut.lastIndexOf(' ')).replace(/[,;:.\s]+$/, '') + '…';
}

export const fmtDate = (d: string | Date | null) =>
  d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '';

/** Every release of every live plugin, newest first. */
export const RELEASES = LIVE.flatMap((p) => p.log.map((l) => ({ p, ...l })))
  .sort((a, b) => (b.date || '').localeCompare(a.date || '') || a.p.order - b.p.order);

export function mailto(p?: Plugin, kind = 'Bug') {
  const subject = p ? `[${p.name} ${p.version}] ${kind}: ` : 'Support: ';
  const body = p
    ? `Plugin: ${p.name} ${p.version}\nEngine version: \nPlatform: \n\nWhat I did:\n\nWhat I expected:\n\nWhat happened:\n\nOutput Log (attach or paste):\n`
    : '';
  return `mailto:${SITE.support}?subject=${encodeURIComponent(subject)}${body ? '&body=' + encodeURIComponent(body) : ''}`;
}

/** URL slug for a blog tag: "Source Control" -> "source-control", "C++" -> "cpp". */
export const tagSlug = (t: string) => t.toLowerCase().replace(/\+/g, 'p').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
