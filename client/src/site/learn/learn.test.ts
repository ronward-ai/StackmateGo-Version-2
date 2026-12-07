import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { ARTICLES, PATHS, articleBySlug, learnUrls, placeInPath } from './content';
import { parseInline, plainText } from './inline';
import { TOPICS, type Article, type Block } from './types';

/** Every string a guide shows, in one list. */
function textsOf(a: Article): string[] {
  const out = [a.title, a.description, a.lead];
  for (const b of a.body as Block[]) {
    if (b.type === 'list' || b.type === 'steps') out.push(...b.items);
    else if (b.type === 'table') out.push(...b.head, ...b.rows.flat());
    else if (b.type === 'image') out.push(b.alt, ...(b.caption ? [b.caption] : []));
    else out.push(b.text);
  }
  return out;
}

/** Every internal link in a guide's text. */
function linksOf(a: Article): string[] {
  return textsOf(a).flatMap(t => parseInline(t)).flatMap(t => (t.kind === 'link' ? [t.href] : []));
}

/** A /learn link resolves when it names the hub, a path or a guide that exists. */
function resolves(href: string): boolean {
  if (href === '/learn') return true;
  const path = href.match(/^\/learn\/path\/([a-z0-9-]+)$/);
  if (path) return PATHS.some(p => p.id === path[1]);
  const slug = href.match(/^\/learn\/([a-z0-9-]+)$/);
  if (slug) return !!articleBySlug(slug[1]);
  return false;
}

describe('the Learn content', () => {
  it('has a guide behind every slug, each slug once', () => {
    const slugs = ARTICLES.map(a => a.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const s of slugs) expect(s).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  it('has every lesson of every path, and no empty path', () => {
    const ids = PATHS.map(p => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const p of PATHS) {
      expect(p.lessons.length).toBeGreaterThan(0);
      for (const slug of p.lessons) expect(articleBySlug(slug), `${p.id} → ${slug}`).toBeDefined();
    }
  });

  it('keeps every description usable as a search snippet', () => {
    for (const a of ARTICLES) {
      expect(a.description.length, a.slug).toBeGreaterThan(50);
      expect(a.description.length, a.slug).toBeLessThanOrEqual(160);
    }
    for (const p of PATHS) expect(p.description.length, p.id).toBeLessThanOrEqual(160);
  });

  it('links only to guides that exist', () => {
    for (const a of ARTICLES) {
      for (const href of linksOf(a)) expect(resolves(href), `${a.slug} links to ${href}`).toBe(true);
      for (const r of a.related ?? []) expect(articleBySlug(r), `${a.slug} related ${r}`).toBeDefined();
      expect(a.related ?? []).not.toContain(a.slug);
    }
  });

  it('files every guide under a real topic, and every topic has guides', () => {
    for (const a of ARTICLES) expect(TOPICS[a.topic], a.slug).toBeDefined();
    for (const t of Object.keys(TOPICS)) expect(ARTICLES.some(a => a.topic === t), t).toBe(true);
  });

  /*
   * The site's house style: no em-dashes. They were one of the tells that made
   * the old landing page read as machine-written. Commas, colons, full stops.
   */
  it('uses no em-dashes', () => {
    for (const a of ARTICLES) {
      for (const t of textsOf(a)) expect(t.includes('—'), `${a.slug}: ${t}`).toBe(false);
    }
    for (const p of PATHS) expect(`${p.title}${p.description}`.includes('—')).toBe(false);
  });

  it('shows only screenshots that exist, each with alt text', () => {
    const images = ARTICLES.flatMap(a => a.body.filter(b => b.type === 'image').map(b => ({ a: a.slug, b })));
    expect(images.length).toBeGreaterThan(0);
    for (const { a, b } of images) {
      if (b.type !== 'image') continue;
      expect(b.src, a).toMatch(/^\/shots\/[a-z0-9-]+\.webp$/);
      expect(fs.existsSync(path.resolve(__dirname, '../../../public', b.src.slice(1))), `${a}: ${b.src}`).toBe(true);
      expect(b.alt.length, a).toBeGreaterThan(20);
    }
  });

  it('lists every page once for the sitemap', () => {
    const urls = learnUrls();
    expect(new Set(urls).size).toBe(urls.length);
    expect(urls).toContain('/learn');
    expect(urls.length).toBe(1 + PATHS.length + ARTICLES.length);
  });
});

describe('resolves', () => {
  it('accepts real pages and refuses invented ones', () => {
    expect(resolves('/learn/rebuy-vs-re-entry')).toBe(true);
    expect(resolves('/learn/path/first-tournament')).toBe(true);
    expect(resolves('/learn/no-such-guide')).toBe(false);
    expect(resolves('/learn/path/nowhere')).toBe(false);
    expect(resolves('/somewhere-else')).toBe(false);
  });
});

describe('placeInPath', () => {
  it('gives the neighbours within the first path a guide is in', () => {
    const first = PATHS[0];
    const second = placeInPath(first.lessons[1])!;
    expect(second.path.id).toBe(first.id);
    expect(second.prev?.slug).toBe(first.lessons[0]);
    expect(second.next?.slug).toBe(first.lessons[2]);
    expect(placeInPath(first.lessons[0])!.prev).toBeUndefined();
  });

  it('is null for a guide in no path', () => {
    expect(placeInPath('rebuy-vs-re-entry')).toBeNull();
  });
});

describe('parseInline', () => {
  it('reads bold and links and leaves the rest as text', () => {
    expect(parseInline('Press **Go Live**, then [read this](/learn/x).')).toEqual([
      { kind: 'text', text: 'Press ' },
      { kind: 'bold', text: 'Go Live' },
      { kind: 'text', text: ', then ' },
      { kind: 'link', text: 'read this', href: '/learn/x' },
      { kind: 'text', text: '.' },
    ]);
    expect(plainText('a **b** [c](/d)')).toBe('a b c');
  });

  it('cannot carry markup', () => {
    const tokens = parseInline('<script>alert(1)</script>');
    expect(tokens).toEqual([{ kind: 'text', text: '<script>alert(1)</script>' }]);
  });
});
