/**
 * Turning a rendered Learn page into a file a search engine can read.
 *
 * Pure string work, free of React, Node and the DOM, so it is tested directly;
 * scripts/prerender-site.tsx does the rendering and the writing. The template is
 * the built index.html: the page keeps every script and stylesheet the app
 * needs, and gains its own title, description, canonical URL and markup.
 */

export const SITE_ORIGIN = 'https://stackmatego.com';

export interface PageMeta {
  path: string;
  title: string;
  description: string;
}

export function escapeAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeText(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** Swap one meta tag's content, matched by its name or property attribute. */
function setMeta(html: string, attr: 'name' | 'property', key: string, content: string): string {
  const pattern = new RegExp(`(<meta\\s+${attr}="${key}"\\s+content=")[^"]*(")`);
  if (pattern.test(html)) return html.replace(pattern, `$1${escapeAttr(content)}$2`);
  return html.replace('</head>', `    <meta ${attr}="${key}" content="${escapeAttr(content)}" />\n  </head>`);
}

/**
 * The template with this page's head and body. Throws when the template has no
 * empty #root to fill, so a changed index.html fails the build loudly instead of
 * shipping pages with nothing in them.
 */
export function injectPage(template: string, meta: PageMeta, bodyHtml: string): string {
  const rootTag = /<div id="root"><\/div>/;
  if (!rootTag.test(template)) throw new Error('prerender: index.html has no empty <div id="root"></div>');

  const url = `${SITE_ORIGIN}${meta.path}`;
  let html = template.replace(/<title>[^<]*<\/title>/, `<title>${escapeText(meta.title)}</title>`);
  html = setMeta(html, 'name', 'description', meta.description);
  html = setMeta(html, 'property', 'og:title', meta.title);
  html = setMeta(html, 'property', 'og:description', meta.description);
  html = setMeta(html, 'name', 'twitter:title', meta.title);
  html = setMeta(html, 'name', 'twitter:description', meta.description);
  html = setMeta(html, 'property', 'og:url', url);
  html = setMeta(html, 'property', 'og:type', 'article');
  html = html.replace(/\s*<link rel="canonical"[^>]*>/, '');
  html = html.replace('</head>', `    <link rel="canonical" href="${escapeAttr(url)}" />\n  </head>`);
  return html.replace(rootTag, `<div id="root" data-prerendered="learn">${bodyHtml}</div>`);
}

/** Where a Learn URL's file is written, relative to the build directory. */
export function fileForPath(path: string): string {
  if (path === '/learn') return 'learn/index.html';
  return `${path.replace(/^\//, '')}.html`;
}

export function sitemapXml(paths: string[], lastmod: string): string {
  const urls = paths
    .map(p => `  <url><loc>${escapeText(`${SITE_ORIGIN}${p}`)}</loc><lastmod>${lastmod}</lastmod></url>`)
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

/**
 * The game pages are private by nature (a tournament's id is in its URL) and
 * worthless in a search result, so they are kept out; the site and Learn are in.
 */
export function robotsTxt(): string {
  return `User-agent: *\nDisallow: /tournament/\nAllow: /\n\nSitemap: ${SITE_ORIGIN}/sitemap.xml\n`;
}
