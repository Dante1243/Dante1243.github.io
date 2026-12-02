import rss from '@astrojs/rss';
import type { APIContext } from 'astro';
import { RELEASES } from '../../lib/plugins';
import { SITE } from '../../site.config.mjs';

export function GET(context: APIContext) {
  return rss({
    title: 'Don Dev plugin updates',
    description: 'New versions of Don Dev Unreal Engine plugins.',
    site: context.site ?? SITE.url,
    items: RELEASES.map((r) => ({
      title: `${r.p.name} ${r.v}`,
      link: `/products/${r.p.slug}/`,
      pubDate: r.date ? new Date(r.date) : undefined,
      content: r.html,
      categories: r.p.cats,
    })),
  });
}
