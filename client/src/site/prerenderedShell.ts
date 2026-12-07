/**
 * The HTML a prerendered page arrived with, kept so it can stay on screen while
 * the Learn chunk loads.
 *
 * scripts/prerender-site.tsx writes each Learn page's markup into #root so
 * search engines and slow phones get the page straight away. React's first
 * render then replaces #root, and the Learn route is lazy, so without this the
 * page would flash to "Loading…" and back. App's Suspense fallback for Learn
 * draws this snapshot instead: the same markup, so nothing visibly changes.
 *
 * Captured once, at module evaluation in main.tsx, before React touches #root.
 */
let snapshot = '';

export function capturePrerenderedShell(root: HTMLElement | null) {
  if (!root || snapshot) return;
  if (root.dataset.prerendered === 'learn') snapshot = root.innerHTML;
}

export function prerenderedShell(): string {
  return snapshot;
}
