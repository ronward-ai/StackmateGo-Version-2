import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createServer } from 'http';
import type { AddressInfo } from 'net';
import { prerenderedFileFor } from '../../server/lib/prerendered';

const { serveStatic } = await import('../../server/vite');

describe('prerenderedFileFor', () => {
  it('maps the Learn URLs to their files', () => {
    expect(prerenderedFileFor('/learn')).toBe('learn/index.html');
    expect(prerenderedFileFor('/learn/')).toBe('learn/index.html');
    expect(prerenderedFileFor('/learn/rebuy-vs-re-entry')).toBe('learn/rebuy-vs-re-entry.html');
    expect(prerenderedFileFor('/learn/rebuy-vs-re-entry/')).toBe('learn/rebuy-vs-re-entry.html');
    expect(prerenderedFileFor('/learn/path/first-tournament')).toBe('learn/path/first-tournament.html');
  });

  it('maps nothing else, and nothing that could leave learn/', () => {
    for (const p of [
      '/', '/tournament/abc', '/learning', '/learn/../.env', '/learn/..', '/learn/a/b',
      '/learn/A-Capital', '/learn/a_b', '/learn/a.html', '/learn/-lead', '/learn/path/../x',
      '/learn/path', '/learn/%2e%2e',
    ]) {
      expect(prerenderedFileFor(p), p).toBeNull();
    }
  });
});

describe('serving the prerendered Learn pages', () => {
  let root: string;
  let url: string;
  let close: () => Promise<void>;

  beforeAll(async () => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'smgo-learn-'));
    const pub = path.join(root, 'dist/public');
    fs.mkdirSync(path.join(pub, 'learn/path'), { recursive: true });
    fs.mkdirSync(path.join(pub, 'assets'), { recursive: true });
    fs.writeFileSync(path.join(pub, 'index.html'), '<title>app shell</title>');
    fs.writeFileSync(path.join(pub, 'assets/app.js'), 'console.log(1)');
    fs.writeFileSync(path.join(pub, 'learn/index.html'), '<title>learn hub</title>');
    fs.writeFileSync(path.join(pub, 'learn/rebuy-vs-re-entry.html'), '<title>rebuy guide</title>');
    fs.writeFileSync(path.join(pub, 'learn/path/first-tournament.html'), '<title>first path</title>');

    const app = express();
    const server = createServer(app);
    const cwd = vi.spyOn(process, 'cwd').mockReturnValue(root);
    serveStatic(app);
    cwd.mockRestore();
    await new Promise<void>(r => server.listen(0, r));
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    close = () => new Promise<void>(r => server.close(() => r()));
  });
  afterAll(async () => {
    await close();
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('serves each page from its own file, never cached', async () => {
    for (const [p, title] of [
      ['/learn', 'learn hub'],
      ['/learn/', 'learn hub'],
      ['/learn/rebuy-vs-re-entry', 'rebuy guide'],
      ['/learn/path/first-tournament', 'first path'],
    ]) {
      const res = await fetch(url + p, { redirect: 'manual' });
      expect(res.status, p).toBe(200);
      expect(await res.text(), p).toContain(title);
      expect(res.headers.get('cache-control'), p).toContain('no-cache');
    }
  });

  it('falls back to the app for a guide that was not prerendered', async () => {
    const res = await fetch(`${url}/learn/not-written-yet`);
    expect(await res.text()).toContain('app shell');
  });

  it('leaves the app and its assets as they were', async () => {
    expect(await (await fetch(`${url}/`)).text()).toContain('app shell');
    expect(await (await fetch(`${url}/tournament/abc`)).text()).toContain('app shell');
    const asset = await fetch(`${url}/assets/app.js`);
    expect(asset.headers.get('cache-control')).toContain('immutable');
  });
});
