// Prépare le site dans dist/ à partir de portfolio.jsx et de photos.json (géré par admin.html).
// Vercel lance ce script à chaque publication. En local : npm install && npm run build
import { readFile, writeFile, mkdir, cp, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import sharp from 'sharp';

const URL_SITE = 'https://www.charlieandreota.com';
const INFO = { name: 'Charlie Andreota', social: '@charlieadt', instagram: 'https://www.instagram.com/charlieadt/', email: 'hello@charlieandreota.com' };
const BIO = 'Photographer and director currently based in Paris, working worldwide. Known for a quiet, intimate visual style utilizing darkroom prints and 16mm film, he seamlessly blends personal documentary projects with high-profile commercial and editorial work.';
const PAGES = {
  cover: { url: '/', title: 'Charlie Andreota | Film Photographer & Director, Paris',
    description: 'Photographer and director based in Paris and worldwide. A quiet, intimate visual style utilizing darkroom prints and 16mm film.' },
  about: { url: '/about', title: 'About Charlie Andreota | Photographer & Director, Paris',
    description: 'Photographer and director currently based in Paris, working worldwide. Known for a quiet, intimate visual style utilizing darkroom prints and 16mm film.' },
  index: { url: '/photography', title: 'Film Photography, Portraits & Editorial | Charlie Andreota',
    description: 'Portraits, personal documentary and editorial work on film by Charlie Andreota, photographer and director based in Paris and worldwide.' },
};
const esc = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const json = (o) => JSON.stringify(o).replace(/</g, '\\u003c');

await rm('dist', { recursive: true, force: true });
await mkdir('dist/site', { recursive: true });
await mkdir('dist/photos');
for (const f of ['icons', 'tokens', 'fonts', 'img', 'part3', 'admin.html', 'photos.json', 'Ines-Hadjhacene-Charlie-Andreota.pdf']) {
  if (existsSync(f)) await cp(f, `dist/${f}`, { recursive: true });
}

/* Photos : l'original est copié tel quel sous un nom lisible, sans toucher à sa qualité ni à sa taille.
   Une photo ajoutée depuis admin.html sans entrée dans photos-textes.json reçoit un texte général. */
const textes = JSON.parse(await readFile('photos-textes.json', 'utf8'));
const photos = await Promise.all(JSON.parse(await readFile('photos.json', 'utf8')).filter((p) => existsSync(p)).map(async (path) => {
  const { width, height } = await sharp(path).metadata();
  const ext = path.match(/\.\w+$/)[0];
  const { slug, alt } = textes[path] ?? { slug: `film-photograph-${path.split('/').pop().replace(ext, '')}`, alt: `Film photograph by ${INFO.name}` };
  const base = `/photos/${slug}`;
  await cp(path, `dist${base}${ext}`);
  return {
    src: `${base}${ext}`, alt, width, height,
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
css.push((await readFile('index.html', 'utf8')).match(/<style>([\s\S]*?)<\/style>/)[1], '.plain:hover{opacity:1}',
  /* le texte descriptif ne doit pas apparaître pendant le chargement d'une photo */ 'img{color:transparent}',
  /* About : aligné sous le nom, sauf sur téléphone où il se place entre les deux liens */
  '@media (min-width:600px){.foot-about{position:absolute;left:50%;transform:translateX(-50%)}}',
  '@media (max-width:350px){.foot{font-size:11px!important}}');
await writeFile('dist/site/all.css', css.join('\n').replaceAll("'../fonts/", "'/fonts/"));

const person = { '@type': 'Person', '@id': `${URL_SITE}/#charlie`, name: INFO.name, jobTitle: ['Photographer', 'Director'], description: BIO, url: `${URL_SITE}/`,
  email: INFO.email, sameAs: [INFO.instagram], knowsAbout: ['Film photography', '16mm film', 'Darkroom printing', 'Portrait photography', 'Documentary photography', 'Editorial photography', 'Commercial photography'],
  workLocation: { '@type': 'City', name: 'Paris' } };
const website = { '@type': 'WebSite', '@id': `${URL_SITE}/#site`, name: INFO.name, url: `${URL_SITE}/`, inLanguage: 'en', publisher: { '@id': person['@id'] } };
const gallery = { '@type': 'ImageGallery', name: PAGES.index.title, url: `${URL_SITE}${PAGES.index.url}`, author: { '@id': person['@id'] },
  image: photos.map((p) => ({ '@type': 'ImageObject', contentUrl: URL_SITE + p.src, name: p.alt, width: p.width, height: p.height,
    creator: { '@id': person['@id'] }, creditText: INFO.name, copyrightNotice: `© ${INFO.name}` })) };

const extra = { index: [gallery], about: [{ '@type': 'ProfilePage', url: `${URL_SITE}${PAGES.about.url}`, mainEntity: { '@id': person['@id'] } }] };

const page = (view) => {
  const { url, title, description } = PAGES[view];
  const SITE = { ...INFO, bio: BIO, view, photos, titles: Object.fromEntries(Object.entries(PAGES).map(([k, p]) => [k, p.title])) };
  const ctx = vm.createContext({ React, SITE: { ...SITE, prerender: true } });
  vm.runInContext(`(()=>{${app}\n})()`, ctx);
  const graph = { '@context': 'https://schema.org', '@graph': [person, website, ...(extra[view] ?? [])] };
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${URL_SITE}${url}">
<meta name="robots" content="max-image-preview:large">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${INFO.name}">
<meta property="og:locale" content="en_US">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${URL_SITE}${url}">
<meta property="og:image" content="${URL_SITE}${photos[0].src}">
<meta property="og:image:alt" content="${esc(photos[0].alt)}">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/favicon.ico" sizes="48x48">
<link rel="icon" href="/icons/icon-192.png" type="image/png" sizes="192x192">
<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png">
<link rel="stylesheet" href="/site/all.css">
<script type="application/ld+json">${json(graph)}</script>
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
await writeFile('dist/index.html', page('cover'));
await mkdir('dist/photography');
await writeFile('dist/photography/index.html', page('index'));
await mkdir('dist/about');
await writeFile('dist/about/index.html', page('about'));

const images = photos.map((p) => `<image:image><image:loc>${URL_SITE}${p.src}</image:loc></image:image>`).join('');
await writeFile('dist/sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
<url><loc>${URL_SITE}/</loc></url>
<url><loc>${URL_SITE}/photography</loc>${images}</url>
<url><loc>${URL_SITE}/about</loc></url>
</urlset>
`);
await cp('icons/favicon.ico', 'dist/favicon.ico');
await writeFile('dist/robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${URL_SITE}/sitemap.xml\n`);
console.log(`3 pages, ${photos.length} photos`);
