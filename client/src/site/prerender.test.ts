import { describe, it, expect } from 'vitest';
import { escapeAttr, fileForPath, injectPage, robotsTxt, sitemapXml, SITE_ORIGIN } from './prerender';

const TEMPLATE = `<!DOCTYPE html>
<html lang="en">
  <head>
    <title>StackMate Go - Poker Tournament Timer</title>
    <meta name="description" content="The app." />
    <meta property="og:title" content="StackMate Go - Poker Tournament Timer" />
    <meta property="og:description" content="The app." />
    <meta property="og:url" content="https://stackmatego.com/" />
    <meta name="twitter:title" content="StackMate Go - Poker Tournament Timer" />
    <meta name="twitter:description" content="The app." />
    <script type="module" src="/assets/index-abc.js"></script>
  </head>
  <body>
    <div id="root"></div>
  </body>
</html>`;

describe('injectPage', () => {
  const html = injectPage(
    TEMPLATE,
    { path: '/learn/rebuy-vs-re-entry', title: 'Rebuy vs re-entry · StackMate Go', description: 'A "rebuy" & a <re-entry>.' },
    '<main><h1>Rebuy vs re-entry</h1></main>',
  );

  it('gives the page its own title, description and canonical URL', () => {
    expect(html).toContain('<title>Rebuy vs re-entry · StackMate Go</title>');
    expect(html).toContain(`<meta name="description" content="A &quot;rebuy&quot; &amp; a &lt;re-entry&gt;." />`);
    expect(html).toContain(`<meta property="og:url" content="${SITE_ORIGIN}/learn/rebuy-vs-re-entry" />`);
    expect(html).toContain(`<link rel="canonical" href="${SITE_ORIGIN}/learn/rebuy-vs-re-entry" />`);
    expect(html).toContain('<meta name="twitter:title" content="Rebuy vs re-entry · StackMate Go" />');
    expect(html).not.toContain('The app.');
    expect(html).not.toContain('Poker Tournament Timer');
    expect(html.match(/<title>/g)).toHaveLength(1);
  });

  it('puts the page in #root, marked so the app can keep it on screen while it loads', () => {
    expect(html).toContain('<div id="root" data-prerendered="learn"><main><h1>Rebuy vs re-entry</h1></main></div>');
  });

  it('keeps the app’s scripts', () => {
    expect(html).toContain('<script type="module" src="/assets/index-abc.js"></script>');
  });

  it('fails loudly on a template it cannot fill', () => {
    expect(() => injectPage('<html><head></head><body></body></html>', { path: '/learn', title: 't', description: 'd' }, 'x'))
      .toThrow(/root/);
  });
});

describe('the files and the sitemap', () => {
  it('writes each URL where the server will look for it', () => {
    expect(fileForPath('/learn')).toBe('learn/index.html');
    expect(fileForPath('/learn/rebuy-vs-re-entry')).toBe('learn/rebuy-vs-re-entry.html');
    expect(fileForPath('/learn/path/first-tournament')).toBe('learn/path/first-tournament.html');
  });

  it('lists every page in the sitemap', () => {
    const xml = sitemapXml(['/', '/learn', '/learn/x'], '2026-12-07');
    expect(xml).toContain(`<loc>${SITE_ORIGIN}/learn/x</loc><lastmod>2026-12-07</lastmod>`);
    expect(xml.match(/<url>/g)).toHaveLength(3);
  });

  it('keeps games out of search and points at the sitemap', () => {
    expect(robotsTxt()).toContain('Disallow: /tournament/');
    expect(robotsTxt()).toContain(`Sitemap: ${SITE_ORIGIN}/sitemap.xml`);
  });

  it('escapes attribute values', () => {
    expect(escapeAttr('"<&>')).toBe('&quot;&lt;&amp;&gt;');
  });
});
