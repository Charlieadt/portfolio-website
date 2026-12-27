// Prépare le site dans dist/ à partir de portfolio.jsx et de photos.json (géré par admin.html).
// Vercel lance ce script à chaque publication. En local : npm install && npm run build
import { readFile, writeFile, mkdir, cp, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import sharp from 'sharp';

const URL_SITE = 'https://www.charlieandreota.com';
const INFO = { name: 'Charlie Andreota', social: '@charlieant', instagram: 'https://www.instagram.com/charlieant/', email: 'hello@charlieandreota.com' };
const WIDTHS = [600, 1000, 1600];
const json = (o) => JSON.stringify(o).replace(/</g, '\\u003c');

await rm('dist', { recursive: true, force: true });
await mkdir('dist/site', { recursive: true });
for (const f of ['tokens', 'fonts', 'img', 'part3', 'admin.html', 'photos.json', 'Giles.pdf', 'Ines-Hadjhacene-Charlie-Andreota.pdf']) {
  if (existsSync(f)) await cp(f, `dist/${f}`, { recursive: true });
}

/* Photos : l'original reste tel quel, avec des tailles WebP plus légères selon l'écran. */
const photos = await Promise.all(JSON.parse(await readFile('photos.json', 'utf8')).filter((p) => existsSync(p)).map(async (path) => {
  const { width, height } = await sharp(path).metadata();
  const base = `/${path.replace(/\.\w+$/, '')}`;
  await Promise.all(WIDTHS.map((w) => sharp(path).resize({ width: w, withoutEnlargement: true }).webp({ quality: 90 }).toFile(`dist${base}-${w}.webp`)));
  return {
    src: `/${path}`, width, height,
    srcSet: WIDTHS.map((w) => `${base}-${w}.webp ${Math.min(w, width)}w`).join(', '),
    /* 86 % de la hauteur d'écran : la même taille sert à l'accueil et à l'agrandissement, déjà en cache. */
    fitSizes: `min(86vw, ${(86 * width / height).toFixed(1)}vh)`,
  };
}));

/* portfolio.jsx est traduit ici une fois pour toutes, au lieu de l'être dans le navigateur de chaque visiteur. */
const require = createRequire(import.meta.url);
const React = require('react');
const { renderToString } = require('react-dom/server');
const app = require('@babel/standalone').transform(await readFile('portfolio.jsx', 'utf8'), { presets: [['react', { runtime: 'classic' }]] }).code;
await writeFile('dist/site/portfolio.js', app);
for (const pkg of ['react', 'react-dom']) await cp(`node_modules/${pkg}/umd/${pkg}.production.min.js`, `dist/site/${pkg}.js`);

/* Un seul fichier de style au lieu de six à la suite. */
const css = [];
for (const f of ['fonts', 'colors', 'typography', 'spacing', 'base']) css.push(await readFile(`tokens/${f}.css`, 'utf8'));
css.push((await readFile('index.html', 'utf8')).match(/<style>([\s\S]*?)<\/style>/)[1], '.plain:hover{opacity:1}');
await writeFile('dist/site/all.css', css.join('\n').replaceAll("'../fonts/", "'/fonts/"));

const page = (url, view) => {
  const SITE = { ...INFO, view, photos };
  const ctx = vm.createContext({ React, SITE: { ...SITE, prerender: true } });
  vm.runInContext(`(()=>{${app}\n})()`, ctx);
  const person = { '@context': 'https://schema.org', '@type': 'Person', name: INFO.name, url: `${URL_SITE}/`, email: INFO.email, sameAs: [INFO.instagram] };
  return `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${INFO.name}</title>
<link rel="canonical" href="${URL_SITE}${url}">
<meta name="robots" content="max-image-preview:large">
<meta property="og:title" content="${INFO.name}">
<meta property="og:url" content="${URL_SITE}${url}">
<meta property="og:image" content="${URL_SITE}${photos[0].src}">
<link rel="stylesheet" href="/site/all.css">
<script type="application/ld+json">${json(person)}</script>
</head>
<body>
<div id="root">${renderToString(React.createElement(ctx.App))}</div>
<script>window.SITE=${json(SITE)}</script>
<script src="/site/react.js"></script>
<script src="/site/react-dom.js"></script>
<script src="/site/portfolio.js"></script>
</body>
</html>
`;
};
await writeFile('dist/index.html', page('/', 'cover'));
await mkdir('dist/photographies');
await writeFile('dist/photographies/index.html', page('/photographies', 'index'));

const images = photos.map((p) => `<image:image><image:loc>${URL_SITE}${p.src}</image:loc></image:image>`).join('');
await writeFile('dist/sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
<url><loc>${URL_SITE}/</loc></url>
<url><loc>${URL_SITE}/photographies</loc>${images}</url>
</urlset>
`);
await writeFile('dist/robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${URL_SITE}/sitemap.xml\n`);
console.log(`2 pages, ${photos.length} photos`);
