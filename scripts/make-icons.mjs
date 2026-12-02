// Draws the app icons and the default social preview image into public/. Run once, or after changing the logo: node scripts/make-icons.mjs
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PLUGINS } from './plugins.config.mjs';

const pub = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const logo = (size, pad = 0) => `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="${-pad} ${-pad} ${28 + pad * 2} ${28 + pad * 2}"><rect x="${-pad}" y="${-pad}" width="${28 + pad * 2}" height="${28 + pad * 2}" fill="#0e1012"/><rect x="1" y="1" width="26" height="26" rx="7" fill="#5b8cff"/><path d="M8 8h5.5a6 6 0 0 1 0 12H8z" fill="none" stroke="#0b0d10" stroke-width="2.6"/><circle cx="20.5" cy="8" r="2" fill="#0b0d10"/></svg>`;
await sharp(Buffer.from(logo(180, 3))).png().toFile(path.join(pub, 'apple-touch-icon.png'));
await sharp(Buffer.from(logo(512, 3))).png().toFile(path.join(pub, 'icon-512.png'));

// 1200x630 social card: logo, name, tagline, one colour bar per plugin.
const colors = PLUGINS.filter((p) => p.status === 'live').map((p) => {
  const dir = path.resolve(pub, '..', 'src', 'data', 'plugins', `${p.slug}.json`);
  return fs.existsSync(dir) ? JSON.parse(fs.readFileSync(dir, 'utf8')).color : '#5b8cff';
});
const bw = 1040 / colors.length;
const og = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
<defs><pattern id="g" width="32" height="32" patternUnits="userSpaceOnUse"><path d="M32 0H0V32" fill="none" stroke="#171a1f" stroke-width="2"/></pattern></defs>
<rect width="1200" height="630" fill="#0e1012"/><rect width="1200" height="630" fill="url(#g)"/>
<g transform="translate(80,96) scale(4)"><rect x="1" y="1" width="26" height="26" rx="7" fill="#5b8cff"/><path d="M8 8h5.5a6 6 0 0 1 0 12H8z" fill="none" stroke="#0b0d10" stroke-width="2.6"/><circle cx="20.5" cy="8" r="2" fill="#0b0d10"/></g>
<text x="80" y="330" font-family="Segoe UI, Arial, sans-serif" font-weight="700" font-size="104" fill="#e9ecef">Don Dev</text>
<text x="80" y="400" font-family="Segoe UI, Arial, sans-serif" font-size="40" fill="#9aa4ae">Plugins and tutorials for Unreal Engine</text>
${colors.map((c, i) => `<rect x="${80 + i * bw}" y="500" width="${bw - 8}" height="10" rx="5" fill="${c}"/>`).join('')}
</svg>`;
await sharp(Buffer.from(og)).png().toFile(path.join(pub, 'og.png'));
console.log('wrote apple-touch-icon.png, icon-512.png, og.png');
