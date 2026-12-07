/**
 * Prerender the public Learn section into static HTML, after `vite build`.
 *
 *   npx tsx scripts/prerender-site.tsx
 *
 * Each Learn page is rendered with react-dom/server into a copy of the built
 * index.html, with its own <title>, description and canonical URL, so search
 * engines and slow phones get the page itself rather than an empty #root. The
 * browser then boots the app over it as normal (site/prerenderedShell.ts keeps
 * the markup on screen while the Learn chunk loads).
 *
 * server/vite.ts serves these files for /learn URLs (server/lib/prerendered.ts).
 * The Dockerfile and `npm run build` both run this after vite build. A deploy
 * that skips it still works, it just serves the empty shell to crawlers.
 */
import fs from 'fs';
import path from 'path';
import { renderToStaticMarkup } from 'react-dom/server';
import { Router } from 'wouter';
import LearnRoute, { learnDescription, learnTitle } from '../client/src/site/learn/LearnPages';
import { learnUrls } from '../client/src/site/learn/content';
import { fileForPath, injectPage, robotsTxt, sitemapXml } from '../client/src/site/prerender';

const dist = path.resolve(import.meta.dirname, '..', 'dist', 'public');
const templatePath = path.join(dist, 'index.html');

if (!fs.existsSync(templatePath)) {
  console.error(`prerender: ${templatePath} not found. Run vite build first.`);
  process.exit(1);
}
const template = fs.readFileSync(templatePath, 'utf8');

const urls = learnUrls();
for (const url of urls) {
  const body = renderToStaticMarkup(
    <Router ssrPath={url}>
      <LearnRoute path={url} />
    </Router>,
  );
  const html = injectPage(template, { path: url, title: learnTitle(url), description: learnDescription(url) }, body);
  const out = path.join(dist, fileForPath(url));
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, html);
}

const today = new Date().toISOString().slice(0, 10);
fs.writeFileSync(path.join(dist, 'sitemap.xml'), sitemapXml(['/', ...urls], today));
fs.writeFileSync(path.join(dist, 'robots.txt'), robotsTxt());

console.log(`prerender: wrote ${urls.length} Learn pages, sitemap.xml and robots.txt`);
