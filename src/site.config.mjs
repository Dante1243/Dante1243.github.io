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

  // Thin banner above the header. Set to null to hide it. Change the id to show a new banner to people who dismissed the old one.
  announcement: {
    id: 'streaming-preloader-pending',
    text: 'Coming soon: Streaming Preloader is waiting for Fab approval.',
    link: '/products/#coming-soon',
    linkText: "See what's next",
  },

  // Paths kept out of the sitemap and marked noindex (empty sections).
  noindex: ['/blog/', '/resources/'],
};
