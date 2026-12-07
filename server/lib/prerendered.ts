/**
 * Which prerendered file, if any, answers a request.
 *
 * scripts/prerender-site.tsx writes the Learn section as static HTML. This maps
 * a URL to that file, and only ever to a name made of lowercase letters, digits
 * and hyphens under learn/, so no request can reach anything else on disk.
 * `/learn` and `/learn/` are the hub; a trailing slash on a guide is accepted.
 */
const SLUG = '[a-z0-9]+(?:-[a-z0-9]+)*';
const HUB = /^\/learn\/?$/;
const PATH_PAGE = new RegExp(`^/learn/path/(${SLUG})/?$`);
const GUIDE = new RegExp(`^/learn/(${SLUG})/?$`);

export function prerenderedFileFor(urlPath: string): string | null {
  if (HUB.test(urlPath)) return 'learn/index.html';
  const p = urlPath.match(PATH_PAGE);
  if (p) return `learn/path/${p[1]}.html`;
  const g = urlPath.match(GUIDE);
  // `index` and `path` are the hub's file and the paths' folder, never guides.
  if (g && g[1] !== 'index' && g[1] !== 'path') return `learn/${g[1]}.html`;
  return null;
}
