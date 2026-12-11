// Site-wide settings. Change values here, not in the pages.
export const SITE = {
  name: 'Don Dev',
  tagline: 'Plugins and tutorials for Unreal Engine',
  description:
    'Unreal Engine plugins for multiplayer, debugging and editor workflows, with full docs, changelogs and support. Sold on Fab.',
  // GitHub Pages user site. Change this (and add public/CNAME) if a custom domain is added later.
  url: 'https://dante1243.github.io',
  author: 'Dante',
  support: 'uedondev@gmail.com',
  seller: 'https://www.fab.com/sellers/dondev',
  github: 'https://github.com/Dante1243',

  // Empty = signup boxes are hidden. Set to the Buttondown username once the account exists.
  buttondown: '',
  // Empty = no analytics. Set to a GoatCounter code (the part before .goatcounter.com) to turn it on.
  goatcounter: '',
  // Empty = no Google Analytics. Set to the GA4 measurement ID (G-XXXXXXXXXX, Admin > Data streams > the web stream).
  // Clicks on the "Get it on Fab" links show in GA as outbound clicks (enhanced measurement, on by default).
  googleAnalytics: 'G-9D18YFWQZ9',
  // Search engine ownership checks. Paste the content="..." value from Google Search Console (HTML tag method)
  // and Bing Webmaster Tools (meta tag method). Empty = no tag.
  googleVerification: 'LbE7-vvIM2gwlIGGEq1HuCg40bWwFAjy6YKvzKR6iOM',
  bingVerification: '',

  // Thin banner above the header. Set to null to hide it. Change the id to show a new banner to people who dismissed the old one.
  announcement: {
    id: 'pathfinding-antiwallhack-live',
    text: "New on Fab: AI Pathfinding Doctor and Anti-Wallhack Net Culler. Find out why AI MoveTo fails, and stop wallhacks on the server.",
    link: '/products/',
    linkText: 'See all plugins',
  },
};
