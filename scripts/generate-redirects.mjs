import fs from 'node:fs';
import path from 'node:path';
import { collisionMessage, planRedirects, redirectHtml } from './redirects.mjs';

const dist = path.join(process.cwd(), 'dist');
if (!fs.existsSync(dist)) {
  console.error('dist/ is missing. Run the site build before generating short URL redirects.');
  process.exit(1);
}

const { ok, collisions } = planRedirects();
for (const article of ok) {
  const html = redirectHtml(article.slug);
  const dir = path.join(dist, article.slug);
  fs.mkdirSync(dir, { recursive: true });
  // /slug/ is the directory index. /slug.html covers hosts that map /slug to the file.
  // GitHub Pages also redirects a bare /slug to /slug/ when this directory exists.
  fs.writeFileSync(path.join(dir, 'index.html'), html);
  fs.writeFileSync(path.join(dist, `${article.slug}.html`), html);
}

if (collisions.length) {
  console.error(collisionMessage(collisions));
  process.exit(1);
}

// Many tools and people try /sitemap.xml first. Astro writes sitemap-index.xml,
// so serve the same index at /sitemap.xml too (a sitemap index is valid there).
const sitemapIndex = path.join(dist, 'sitemap-index.xml');
if (fs.existsSync(sitemapIndex)) {
  fs.copyFileSync(sitemapIndex, path.join(dist, 'sitemap.xml'));
  console.log('Wrote sitemap.xml (copy of sitemap-index.xml).');
} else {
  console.error('sitemap-index.xml is missing from dist/.');
  process.exit(1);
}

console.log(`Wrote ${ok.length} short URL redirect${ok.length === 1 ? '' : 's'}.`);
