// @ts-check
import fs from 'node:fs';
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import { SITE } from './src/site.config.mjs';

// The blog and resources pages are noindex while they are empty, so they stay out of the sitemap until then too.
const hasPosts = fs.readdirSync('./src/content/blog').some(
  (f) => f.endsWith('.md') && !/^draft:\s*true\s*$/m.test(fs.readFileSync(`./src/content/blog/${f}`, 'utf8')),
);
const hasResources = JSON.parse(fs.readFileSync('./src/data/resources.json', 'utf8')).length > 0;
const empty = [...(hasPosts ? [] : ['/blog/']), ...(hasResources ? [] : ['/resources/'])];

export default defineConfig({
  site: SITE.url,
  trailingSlash: 'always',
  build: { format: 'directory' },
  integrations: [sitemap({ filter: (page) => !empty.some((p) => page === SITE.url + p) })],
  markdown: {
    shikiConfig: { themes: { light: 'github-light', dark: 'github-dark' }, defaultColor: 'dark' },
  },
});
