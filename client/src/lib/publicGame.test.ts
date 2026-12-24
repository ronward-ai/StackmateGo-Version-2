import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { followPublicGame, untilItWorks, POLL_MS, READ_TIMEOUT_MS } from './publicGame';

const doc = (n: number) => ({ ok: true, status: 200, json: async () => ({ fields: { n: { integerValue: String(n) } } }) });
const snap = (n: number, fromCache = false) => ({ exists: () => true, data: () => ({ n }), metadata: { fromCache } });

let next: (s: any) => void; let fail: () => void; let answer: (init: any) => Promise<any>;
let games: number[]; let reach: boolean[]; let missing: number; let off: ReturnType<typeof vi.fn>; let reads: number;
const follow = () => followPublicGame('u', (n, f) => { next = n; fail = f; return off as any; }, {
  onGame: d => games.push(d.n), onMissing: () => { missing += 1; }, onReachable: r => reach.push(r),
});
const tick = (ms = 0) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => {
  vi.useFakeTimers(); games = []; reach = []; missing = 0; reads = 0; off = vi.fn();
  vi.stubGlobal('fetch', vi.fn((_u: string, init: any) => { reads += 1; return answer(init); }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('followPublicGame', () => {
  it('a failed read is tried again until it answers', async () => {
    let n = 0; answer = async () => { if (++n < 4) throw new Error('offline'); return doc(7); };
    const stop = follow();
    await tick(20_000);
    expect(games[0]).toBe(7);
    expect(reach.slice(0, 4)).toEqual([false, false, false, true]);
    stop();
  });

  it('a read that never answers is abandoned and tried again', async () => {
    let n = 0;
    answer = init => ++n === 1
      ? new Promise((_r, no) => init.signal.addEventListener('abort', () => no(new Error('aborted'))))
      : Promise.resolve(doc(1));
    const stop = follow();
    await tick(READ_TIMEOUT_MS + 1_500);
    expect(games).toEqual([1]);
    stop();
  });

  it('keeps asking while the live connection never comes up, and stops when it does', async () => {
    let n = 0; answer = async () => doc(++n);
    const stop = follow();
    await tick(POLL_MS * 2 + 100);
    expect(games).toEqual([1, 2, 3]);
    next(snap(50));
    await tick(POLL_MS * 5);
    expect(games).toEqual([1, 2, 3, 50]);
    stop();
  });

  it('asks again when the live connection drops, and never goes back to its old copy', async () => {
    answer = async () => doc(1);
    const stop = follow(); await tick();
    next(snap(5)); const before = reads;
    answer = async () => doc(6);
    next(snap(5, true)); await tick(10);
    expect(reads).toBe(before + 1);
    next(snap(5, true)); await tick(10);
    expect(games.at(-1)).toBe(6);
    fail(); await tick(10);
    expect(games.at(-1)).toBe(6);
    stop();
  });

  it('a slow read does not overwrite what the live connection already sent', async () => {
    let let_go: (v: any) => void; answer = () => new Promise(r => { let_go = r; });
    const stop = follow();
    next(snap(9)); let_go!(doc(1)); await tick(10);
    expect(games).toEqual([9]);
    stop();
  });

  it('no such game is final, and stopping stops everything', async () => {
    answer = async () => ({ ok: false, status: 404 });
    follow(); await tick(POLL_MS * 3);
    expect([missing, reads]).toEqual([1, 1]);
    expect(off).toHaveBeenCalled();
    answer = async () => doc(1);
    const stop = follow(); await tick(); stop(); const at = reads;
    await tick(POLL_MS * 3); next(snap(3));
    expect(reads).toBe(at); expect(games).toEqual([1]);
  });
});

it('untilItWorks retries, and stops once it has', async () => {
  let n = 0; const attempt = vi.fn(async () => { if (++n < 3) throw new Error('no'); });
  vi.spyOn(console, 'error').mockImplementation(() => {});
  untilItWorks(attempt); await tick(60_000);
  expect(attempt).toHaveBeenCalledTimes(3);
});
