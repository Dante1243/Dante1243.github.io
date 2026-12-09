# Don Dev website: plan

## What it is

A professional site for Don Dev, the Fab seller name. It shows the Unreal Engine plugins for sale, with blog posts, demo videos, links to Fab and free extras that aren't on Fab.

- Site title: **Don Dev**
- Tagline: "Plugins and tutorials for Unreal Engine"
- Hosting: GitHub Pages at https://dante1243.github.io/ (repo `Dante1243/Dante1243.github.io`, no custom domain yet)
- Build: Astro. Products and docs are generated from the plugin repos; posts are Markdown files.
- Fab seller page: https://www.fab.com/sellers/dondev

**Status (2026-12-02):** live at https://dante1243.github.io/. This folder is the git repo (private, `Dante1243/Dante1243.github.io`); every push to `main` rebuilds and redeploys in about 3 minutes. It replaced the old profile page, whose `index.md` is still in the git history.

There are already 11 plugins on Fab (see "Plugins at launch"), each with listing text, a user guide, gallery images and its own accent colour in its repo under `D:\Marketplace`. The site reuses that material instead of retyping it.

## Goals

1. Rank for problem searches such as "replicated instanced static mesh Unreal", where the plugin's Fab page doesn't show up.
2. Link every plugin and post to its Fab listing, which may also help Google find those pages.
3. Be the one home for docs and support. The user guides now live in Google Docs; the site becomes the main copy and the Fab listings and `.uplugin` files point to it.
4. Grow a newsletter list so each new plugin launches to people who already asked to hear about it.

## Look

Dark, clean, easy to scan.

- https://unrealdirective.com/ : big headline, browse buttons, bordered panels, one accent colour
- https://unreal-garden.com/ : simple tutorial hub, tagged post cards

Comparable sites checked on 2026-12-02:

- https://logicdriver.com/ : one plugin, features split into short "do this, then this" sections, screenshot carousel, docs on their own pages
- https://tomlooman.com/ : featured posts, browse by category, search, newsletter signup, free sample projects
- https://voxelplugin.com/ : full-width demo video behind the headline, Documentation and Discord in the top bar, free vs paid comparison, support email on the page

Use these for direction only. Don't copy their branding, text or assets.

### Theme

- **Dark is the default for everyone**, even when the visitor's OS is set to light.
- A sun/moon button in the top bar switches to light. The choice is saved in `localStorage` and applied by a tiny inline script in `<head>`, so the page never flashes the wrong theme on load. Switching fades from one theme to the other (about 0.3 s).
- Moving between pages fades too: the old page fades out, the new one fades up, and the top bar stays still. This uses the browser's built-in cross-page view transitions (no extra script); browsers without them just switch instantly. Both fades are off for visitors who turn motion off.
- Both themes are real designs, not an inverted afterthought: code highlighting (Shiki dual themes), diagrams, logo and screenshots borders all have light and dark values. `<meta name="theme-color">` follows the active theme.
- Site accent: one colour for the site chrome (buttons, links, focus rings). Each plugin also keeps its own Fab accent colour (from its `listing.json`) on its card, page header and docs, so the site matches the store art.

## Pages

Top bar: Products, Docs, Blog, Resources, About, plus search and the theme switch. No Discord. Blog is always in the top bar; while it has no posts, its page says the first posts are coming and is kept out of Google (`noindex`, not in the sitemap). Resources stays out of the top bar and footer, and out of Google, until it has something in it. Both switch over by themselves once there is content.

Every top bar link opens its own page with its own URL (`/products/`, `/docs/`, `/blog/`, `/resources/`, `/about/`). They are not sections of one long home page that the top bar scrolls to. The home page only previews them, with "All products" and "All posts" links to the full pages. Each product, post and docs section also gets its own URL, for example `/products/replicated-ism/`, `/blog/replicated-ism-ue5/` and `/docs/replicated-ism/quick-start/`.

The real site in `src/` follows the mockup in `mockup/home.html`, which is now only a first draft (see "Mockup").

| Page | URL | Contents |
|---|---|---|
| Home | `/` | Headline, one line about Don Dev and the two main buttons (no animation or graphic), "find a plugin by problem" links, featured products, 3 to 6 recent posts, newsletter signup |
| Products | `/products/` | Card per plugin: Fab thumbnail, one-line pitch, UE versions, Editor / Runtime badge. Filter by category. "Coming soon" strip at the end |
| Product page | `/products/<slug>/` | Hero image (the first gallery image until there is a demo video), features in short sections, screenshot gallery with the Fab captions, requirements box, FAQ, changelog, related plugins, posts about it, "Get it on Fab" and "Read the docs" buttons |
| Docs index | `/docs/` | One card per plugin with links to its sections |
| Plugin docs | `/docs/<slug>/<section>/` | That plugin's guide split into pages, with a sidebar for that plugin only, an "On this page" list, previous / next links |
| Blog | `/blog/` | Featured posts, then post cards with tags, browsable by tag (`/blog/tags/<tag>/`) |
| Blog post | `/blog/<slug>/` | Article, demo video, text link to the plugin on Fab, related posts, newsletter signup at the end |
| Resources | `/resources/` | Example projects, cheat sheets, free snippets, benchmarks |
| What's new | `/changelog/` | Every plugin's releases in one list, newest first, with an RSS feed |
| Compatibility | `/compatibility/` | Table of every plugin against UE 5.4 to 5.8, Win64 / Mac / Linux, Editor or Runtime |
| About | `/about/` | Who makes the plugins ("Dante", no surname), Fab seller page, GitHub; YouTube once there are videos |
| Support | `/support/` | How to get help, what to include in a bug report, licensing and refund FAQ, response time |
| Privacy | `/privacy/` | What the newsletter and analytics collect |
| Not found | `/404.html` | Short message, search box, links to Products and Docs |

### Plugins at launch

All 11 are live on Fab (Streaming Preloader was approved on 2026-12-03). Fab listing URL: `https://www.fab.com/listings/<listing id>`.

**The listing id is not the id in the `.uplugin` `FabURL`.** That one is the Epic launcher's product id and gives a 404 on fab.com. The listing ids below were copied from the seller page on 2026-12-03 and live in `scripts/plugins.config.mjs` (`fab:`). A new plugin gets its listing id from https://www.fab.com/sellers/dondev once Fab approves it; until then it stays `status: 'pending'`.

| Plugin | Slug | Category | Kind | Repo folder | Fab listing id |
|---|---|---|---|---|---|
| Replicated ISMs | `replicated-ism` | Multiplayer | Runtime | ReplicatedISM | b1b32700-116c-4ddc-ac97-9a9777b45f1e |
| Precise Net Clock | `precise-net-clock` | Multiplayer | Runtime | PreciseNetClock | e712502b-ce8e-4bbc-b310-dbfe16cbe602 |
| Live Replication Debugger | `replication-debugger` | Multiplayer, Debugging | Runtime | ReplicationDebugger | 857c4531-cef7-45d8-9326-693d5c5573c5 |
| Online Session Doctor | `online-session-doctor` | Multiplayer, Debugging | Editor + Runtime | OnlineSessionDoctor | 28cf418f-2d1d-4274-9fa9-a6aa9f43b5ce |
| Crash Inspector | `crash-inspector` | Debugging | Editor | CrashInspector | c4215b66-bb3d-4443-bf41-1be9e920a4a0 |
| Save Game Inspector & Repair | `save-game-inspector` | Debugging | Editor | SaveGameInspector | caa28cf5-3790-44f8-8773-6999652e1598 |
| Blueprint Status Scanner | `blueprint-status-scanner` | Debugging, Editor | Editor | BlueprintErrorScanner | f9071603-40b5-4f08-8fda-139a95b54144 |
| Level Performance Heatmap | `level-heatmap` | Performance | Editor | LevelHeatmap | b2dfeb06-3556-4b59-be8d-bf9e3c10764d |
| Streaming Preloader | `streaming-preloader` | World Partition | Runtime | StreamingPreloader | e9d81ab8-38c9-41ee-896a-c61fc99fbbab |
| Team Git | `team-git` | Editor | Editor | TeamGit | 7e09091f-9d51-469d-a95a-42daa5fa72df |
| Bulk Asset Actions | `bulk-asset-actions` | Editor | Editor | UltimateAssetActionLibrary | d6dcfc01-6503-4c9c-a836-51a1f883b067 |

Waiting for Fab approval (`status: 'pending'`; the first four submitted 2026-12-06, AI Pathfinding Doctor 2026-12-08, Montage Debugger and AI Perception Debugger 2026-12-09): synced like the live plugins, but shown only as cards in the Coming soon section on Products, with a newsletter signup. They get product and docs pages when Fab approves them: add the listing id from the seller page and set `status: 'live'`. A test build with the first four set to live built every page with no broken links.

| Plugin | Slug | Category | Kind | Repo folder |
|---|---|---|---|---|
| Build Error Doctor | `build-error-doctor` | Debugging, Editor | Editor | BuildErrorDoctor |
| Editor Startup Doctor | `editor-startup-doctor` | Performance, Editor | Editor | EditorStartupDoctor |
| Replay File Inspector | `replay-file-inspector` | Debugging | Editor | ReplayInspector |
| World Partition Inspector | `world-partition-inspector` | World Partition, Debugging | Editor + Runtime | WPInspector |
| AI Pathfinding Doctor | `ai-pathfinding-doctor` | AI, Debugging | Editor + Runtime | PathfindingDoctor |
| Montage Debugger | `montage-debugger` | Animation, Debugging | Editor + Runtime | MontageDebugger |
| AI Perception Debugger | `ai-perception-debugger` | AI, Debugging | Editor + Runtime | PerceptionDebugger |

In development (`SOON`, shown as "In development" cards from the .uplugin name and description): Anti-Wallhack Net Culler and Rubber-Banding Debugger, both Fab drafts on 2026-12-09. Move a plugin from `SOON` to `PLUGINS` with `status: 'pending'` when it is submitted. The Coming soon section is hidden when it has nothing to show. MadmaxBP (in the UltimateAssetActionLibrary repo) is not listed.

"Find a plugin by problem" on the home page groups these by the question a visitor arrives with, for example "My multiplayer game lags", "Players are crashing and I can't read the reports", "My level runs slowly", "Saves are getting corrupted".

## Content pipeline

The plugin repos already hold almost everything a product page and its docs need. A script copies it into the site so nothing is typed twice.

`scripts/sync-plugins.mjs` (`npm run sync`, run by hand on this PC, because GitHub Actions can't see `D:\Marketplace`) reads each repo listed in `scripts/plugins.config.mjs` and writes one data file per plugin to `src/data/plugins/<slug>.json` and its images to `src/assets/plugins/<slug>/`:

- `.uplugin` → name, version, module types
- `listing.json` → name, pitch, kind, engine versions, platforms, accent colour
- `Listing.md` / `FabListing.md` → features, feature groups, setup, technical details, FAQ
- `UserGuide.html` → one docs page per `<h2>` section (Installation, Quick start, ..., Troubleshooting & FAQ). The HTML is kept as it is, with ids added to `<h3>` headings for the "On this page" list and wide tables made scrollable. Links back to Google Docs are reported as warnings.
- The guide's "Changelog" section → the product page changelog and What's new. Each version's date is the day the `.uplugin` was bumped to it, read from the repo's git history; a version that was never committed on its own has no date.
- `Docs/Media/out/*.png` or `Docs/Fab/Media/out/*.png` (gallery, `Thumbnail.png`, `Icon1024.png`) → WebP at 1600px wide (icon as a 256px PNG). Astro then makes the smaller sizes at build time. Unchanged images are skipped; `npm run sync -- --force` redoes them all.
- `captions.json` → gallery captions (title and subtitle per image)
- `out/extras/NN_*.png` → blog-only images in `src/assets/blog/<slug>/` (WebP, 1600px). They never reach the product page. Each folder's `extras/captions.json` has the alt text, the post section and how each chart was measured. Posts reference them as `../../assets/blog/<slug>/NN_name.webp`. Images in posts open full size when clicked.
- `src/data/soon.json` → the Coming soon list.

Other rules:

- The synced files are committed, so the site builds without the plugin repos.
- Hand-written parts live in `scripts/plugins.config.mjs` and are never overwritten: order, slug, Fab listing id, categories, the "What are you stuck on?" line, related plugins, colour override, pending status, and the Coming soon names.
- The repos don't all use the same layout (`Docs/Fab/` in most, `Docs/` in ReplicatedISM, BlueprintErrorScanner and UltimateAssetActionLibrary). The script handles both. BlueprintErrorScanner and UltimateAssetActionLibrary have no `listing.json`, so their engine versions and platforms come from the listing text and their colours are set in the config.
- Never copies source code, `Builds/` or `HostProject/`.
- Later: the `fab-listing` and `plugin-bugfix-release` skills run the sync too, so a release updates the site in the same pass.

## Convenience features

- **Search** (Ctrl K / ⌘ K and `/`): Pagefind, built at deploy time, no server. Covers products, docs and posts, with results grouped by type.
- **Theme switch**: see "Theme".
- **Docs**: a plugin switcher and per-plugin sidebar (a closed "Sections" list on phones), "On this page" list on wide screens, previous / next links, the plugin version and engine versions the page applies to, and a "Report a problem with this page" mailto link.
- **Code blocks**: syntax highlighting in posts (Shiki, light and dark), a copy button on every code block in docs and posts.
- **Heading links**: every heading in docs and posts gets a `#` link, so support replies can point to the exact section.
- **Videos**: there are no demo videos yet, so product pages use the first gallery image. A post can set a `youtube` id, which shows the video's thumbnail linking to YouTube. A click-to-play embed (`youtube-nocookie.com`) on product pages comes with the first video.
- **Screenshot gallery**: click to open full size, arrow keys and swipe to move between images, Esc to close.
- **Sticky "Get it on Fab" bar** on product pages once the main button scrolls out of view, especially on phones.
- **Announcement bar** at the top for a new release or a Fab sale, dismissible, remembered per visitor.
- **Badges** ("New", "Updated"): left out for now, because every plugin came out in the last two months and every card would say "New". Add them once releases are spread out.
- **RSS feeds**: blog (`/rss.xml`) and changelog (`/changelog/rss.xml`).
- **Mobile**: a menu button on phones instead of a sideways-scrolling nav; docs sidebar becomes a "Sections" dropdown.
- **Back to top** button on long pages.
- **Reading time** and "Updated" date on posts.
- **Print**: docs pages print cleanly (no nav, links shown).

## Accessibility and performance

- Skip-to-content link, visible focus rings, real buttons and links, alt text on every image, captions on demo videos.
- Respect `prefers-reduced-motion`: no sliding transitions for people who turn motion off.
- Colour contrast checked in both themes (WCAG AA).
- Fonts self-hosted (no Google Fonts request), subset, `font-display: swap`.
- Images sized, in WebP at several widths, and lazy-loaded below the fold.
- Target: Lighthouse 95+ on every page type, on a phone. Not measured yet; run it once the site is live.

## Privacy and legal

- Analytics: GoatCounter (free, cookieless), so no cookie banner is needed. It counts page views and clicks on the "Get it on Fab" buttons, to see which pages send buyers to Fab. Off until a GoatCounter site code is put in `goatcounter` in `src/site.config.mjs`.
- Privacy page: says only what is switched on. With nothing switched on it says the site stores nothing beyond the theme and the dismissed announcement in the visitor's own browser.
- Footer: "Unreal Engine is a trademark of Epic Games. Don Dev is not affiliated with Epic Games."
- Licensing and refunds: Fab handles both. The Support page explains Personal vs Professional licences in a few lines and links to Fab's own terms and refund policy, without restating them.

## Support

- Support email: **uedondev@gmail.com**, the same address as every Fab listing. Shown in the footer of every page and on the Support page.
- Support page lists what to include: plugin and version, engine version and platform, steps, expected vs actual, the Output Log. A "Email support" button opens a mailto with a subject (`[Plugin name] bug:`) and that checklist filled in.
- Each product page links to its Troubleshooting docs page before the email address.

## SEO basics

- A unique title and description on every page; canonical URLs; one `<h1>` per page.
- `sitemap.xml` (Astro sitemap) and `robots.txt`.
- Social preview images: the plugin's Fab thumbnail on its product, docs and post pages; a site card (`public/og.png`) everywhere else.
- Structured data: `SoftwareApplication` for products (no price, because the page shows none), `BlogPosting` for posts, `TechArticle` for docs, `BreadcrumbList` everywhere, `Organization` on the home page. `VideoObject` once a video is embedded.
- Internal links: every post links to its plugin, every product page lists its posts, docs link to related posts.
- Google Search Console and Bing Webmaster Tools once the site is live; submit the sitemap.
- Slugs never change once published. If one has to, add a redirect page (Astro `redirects`), since GitHub Pages has no server-side redirects.

## Build and deploy

- GitHub repo `Dante1243/Dante1243.github.io`, deployed to GitHub Pages by `.github/workflows/deploy.yml` on every push to `main`: the official `withastro/action` builds the site and the search index, `npm run check-links` stops the deploy if any internal link or anchor is broken, then it deploys.
- The repo has to be named exactly `Dante1243.github.io` so it is the account's user site and pages sit at the root, not under `/repo-name/`. In the repo's Settings → Pages, set Source to "GitHub Actions" (one time).
- Later CI checks: external links (Fab, YouTube), HTML validity, Lighthouse on the home, a product, a docs and a post page.
- A custom domain can come later: it is one setting in GitHub Pages plus a `CNAME` file, and `url` in `src/site.config.mjs` and the sitemap line in `public/robots.txt` change with it. Google treats it as a site move, so if a domain is likely, switch before submitting to Search Console and before pointing the Fab listings at the site.

## Working on the site

Node.js 26 is installed on this PC. From this folder:

| Command | What it does |
|---|---|
| `npm install` | Once, or after `package.json` changes |
| `npm run sync` | Re-read the plugin repos after a listing, guide, gallery image or version changes. Add `-- --force` to redo every image |
| `npm run dev` | Live preview at http://localhost:4321/ while editing (search only works in a full build) |
| `npm run build` | Build the site into `dist/` and make the search index |
| `npm run preview` | Serve the last build at http://localhost:4321/ |
| `npm run check-links` | After a build, check every internal link and anchor |
| `npm run check-prose` | Flag filler and staged phrasing in blog posts |
| `node scripts/make-icons.mjs` | Remake `og.png`, `apple-touch-icon.png` and `icon-512.png` in `public/` after a logo or plugin colour change |

Where things are:

- `src/site.config.mjs`: site name, address, support email, GitHub, Buttondown and GoatCounter codes, the announcement bar. (Which empty pages stay out of the sitemap is worked out in `astro.config.mjs`.)
- `scripts/plugins.config.mjs`: the plugin list and the hand-written parts (see "Content pipeline").
- `src/content/blog/*.md`: posts. Front matter: `title`, `description`, `date`, optional `updated`, `tags`, `plugin` (a slug, for the "Get it on Fab" box and share image), `youtube` (video id), `featured`, `draft`.
- `src/data/resources.json`: the Resources list (empty for now).
- `src/styles/global.css`: all styles; theme colours are at the top.

Checked on 2026-12-03 (local build): 182 pages, 171 in the search index, 8,573 internal links and anchors with none broken, every Fab link taken from the seller page, no sideways scrolling on any page at 375px, both themes, search, screenshot viewer, phone menu and sticky Fab bar work. Each page type has one `<h1>`, a title, description, canonical URL and structured data.

## Newsletter

How sending works, since the site itself can't send email:

- A free account on **Buttondown** (free up to 100 subscribers) holds the list. MailerLite is the alternative if the list grows past that (free up to 250).
- The signup boxes on the site post the email address straight to Buttondown's signup form. Buttondown sends the confirmation email and handles unsubscribes.
- When a plugin launches or gets a big update, Dante writes a short email in Buttondown's editor (a few lines, the Fab link, a screenshot) and clicks Send. Roughly one email a month at most.
- Until the account exists, the signup boxes stay hidden, not broken. Once it does, put the Buttondown username in `buttondown` in `src/site.config.mjs` and rebuild.

## Build order

1. ~~Site skeleton: layout, theme switch, top bar, footer, search, 404, Privacy and Support pages.~~ Done.
2. ~~Content sync script, run for all 11 plugins.~~ Done.
3. ~~Products, product pages, Docs, Compatibility and What's new for all 11.~~ Done.
4. Home page, About and newsletter box: done. Blog: one post per plugin, 11 in all, written 2026-12-03 (not pushed yet; see "Blog posts").
5. Live on https://dante1243.github.io/ since 2026-12-02. Next: analytics and Search Console, then point each Fab listing's docs link and each `.uplugin` `DocsURL` at the site (the Google Docs stay up with a "moved to" note at the top, because installed copies still link to them).
6. Resources, once there are two or three things to put in it.

## Blog posts

One post per plugin, in `src/content/blog/`, each built around the problem search that plugin answers. Dante's answers and the writing rules are in `notes/blog-interview.md`, which is kept on this PC only (gitignored, never committed or published).

- Shape: a short opener, a Background section in Dante's own words, how the engine behaves (with the engine function or file and a link to Epic's docs), how the plugin handles it, and a Usage section. The page template adds the Fab and docs links, so posts have no closing section.
- Wording: plain statements of fact. No quips, question or clickbait headings, staged contrasts, intensifiers or sign-offs. Run `npm run check-prose` on every post and re-read each line it flags.
- Every engine claim was checked in the engine source for UE 5.4 to 5.8 (`D:\UE_5.x`); every number comes from the plugin's own docs, listing or benchmark.
- Code from inside a plugin only where Dante approved that exact snippet. No post names the game, names competitors, or gives away how to rebuild a plugin; the full list of rules is in the notes file.
- Dates are 2026-12-03 with minutes 12:49 to 12:59, which only set the list order (Replicated ISMs first, then the plugin order). Change the dates if posts are released one by one instead.
- New posts: add `src/content/blog/<slug>.md` with `title`, `description` (under 160 characters), `date`, `tags` (reuse: Multiplayer, Replication, C++, Debugging, Editor, Performance, World Partition, Blueprints, Source Control, Online) and `plugin`.

## Rules

- No "Unreal" or "UE" in the site name or domain.
- Embed full demo videos from YouTube. Only short, compressed, muted loops (a few MB) go in the repo.
- No paid plugin source in the site or example repos.
- Nothing like a checkout on the site. Buying happens on Fab.
- No prices on the site. Fab sales change them, so every buy button says "Get it on Fab".
- Social proof such as Fab ratings, download counts or quotes only once they're real.

## Decisions (2026-12-02)

- Dark theme for everyone by default, with a Dark / Light switch that is remembered. No "System" option.
- Unreleased plugins appear only as a "Coming soon" strip with a newsletter signup.
- No prices on the site.
- Support stays on uedondev@gmail.com.
- Site accent stays blueprint blue.
- No Discord. No demo videos yet. No custom domain yet: GitHub Pages address.
- GitHub account: Dante1243. The About page says "Dante", without the surname.
- 2026-12-03: no animated demo or decorative graphic on the home page; the site should look like a professional store, not a toy. The Blog tab is always shown. Theme switches and page changes fade.
- "What are you stuck on?" lines say the problem the way a buyer would put it, e.g. "My Git plugin doesn't support file locks", "I can't see where my level's performance is bad", "I don't have an accurate server clock synced to clients".

## Mockup

`mockup/home.html` was the first draft of every page, kept for reference. The real site replaced it. Its data comes from `mockup/build-data.ps1` (the PowerShell draft of `sync-plugins.mjs`), which writes `mockup/data.js` and `mockup/img/`. To view it, run `mockup/serve.ps1` and open http://localhost:8765/. It can be deleted once the site is live.

## Needed from Dante

- Add the site to Google Search Console and Bing Webmaster Tools and submit `https://dante1243.github.io/sitemap-index.xml`
- Later: a Buttondown account (newsletter), a GoatCounter account (analytics), YouTube links once there are demo videos
- After go-live: point each Fab listing's docs link and each `.uplugin` `DocsURL` at the site
- Read the 11 blog posts and say what to change before they're pushed live
