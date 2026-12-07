import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Router } from 'wouter';
import LearnRoute, { learnDescription, learnTitle } from './LearnPages';
import { PATHS, articleBySlug } from './content';

const at = (path: string) => render(<Router ssrPath={path}><LearnRoute path={path} /></Router>);

describe('the Learn pages', () => {
  it('lists every guided path on the hub', () => {
    at('/learn');
    for (const p of PATHS) expect(screen.getAllByText(p.title).length).toBeGreaterThan(0);
    // The path cards link to every path page.
    const hrefs = screen.getAllByRole('link').map(a => a.getAttribute('href'));
    for (const p of PATHS) expect(hrefs).toContain(`/learn/path/${p.id}`);
  });

  it('shows a guide with its path position and the next guide', () => {
    const path = PATHS[0];
    const slug = path.lessons[0];
    at(`/learn/${slug}`);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(articleBySlug(slug)!.title);
    expect(screen.getByText(`Part 1 of ${path.lessons.length}`)).toBeTruthy();
    const next = screen.getByRole('navigation', { name: 'Previous and next in this path' });
    expect(next.textContent).toContain(articleBySlug(path.lessons[1])!.title);
    expect(next.textContent).not.toContain('Previous');
  });

  it('shows a path with all its guides in order', () => {
    const path = PATHS[1];
    at(`/learn/path/${path.id}`);
    const titles = path.lessons.map(s => articleBySlug(s)!.title);
    const found = screen.getAllByRole('listitem').map(li => li.textContent ?? '');
    titles.forEach((t, i) => expect(found[i]).toContain(t));
  });

  it('says so for a guide that does not exist', () => {
    at('/learn/no-such-guide');
    expect(screen.getByText('That guide is not here')).toBeTruthy();
  });

  it('opens a guide whose URL ends in a slash', () => {
    at('/learn/rebuy-vs-re-entry/');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(articleBySlug('rebuy-vs-re-entry')!.title);
  });

  it('renders on the server, which is how search engines get it', () => {
    const slug = 'rebuy-vs-re-entry';
    const html = renderToStaticMarkup(<Router ssrPath={`/learn/${slug}`}><LearnRoute path={`/learn/${slug}`} /></Router>);
    expect(html).toContain(`<h1 class="`);
    expect(html).toContain(articleBySlug(slug)!.title);
    expect(html).toContain('href="/learn/bust-outs-and-rebuys"');
  });

  it('titles and describes each page for search', () => {
    expect(learnTitle('/learn/rebuy-vs-re-entry')).toMatch(/^Rebuy vs re-entry/);
    expect(learnTitle('/learn/path/first-tournament')).toMatch(/^Run your first tournament/);
    expect(learnTitle('/learn/nope')).toMatch(/^Not found/);
    expect(learnDescription('/learn/rebuy-vs-re-entry')).toBe(articleBySlug('rebuy-vs-re-entry')!.description);
    expect(learnDescription('/learn').length).toBeLessThanOrEqual(160);
  });
});
