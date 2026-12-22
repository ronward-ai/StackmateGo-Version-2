import { describe, it, expect } from 'vitest';
import { onceConfirmed } from './onceConfirmed';

describe('onceConfirmed', () => {
  it('ignores the cache until the server has answered, then passes everything', () => {
    const seen: number[] = [];
    const next = onceConfirmed<{ n: number; metadata: { fromCache: boolean } }>(s => seen.push(s.n));
    next({ n: 1, metadata: { fromCache: true } });
    next({ n: 2, metadata: { fromCache: true } });
    expect(seen).toEqual([]);
    next({ n: 3, metadata: { fromCache: false } });
    next({ n: 4, metadata: { fromCache: true } });
    expect(seen).toEqual([3, 4]);
  });
});
