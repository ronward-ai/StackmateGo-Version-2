import { describe, it, expect } from 'vitest';
import { clockIsNews, isNews, mergeSettings } from './snapshotFields';

const doc = (over: any = {}) => ({
  settings: { currency: '£', enableVoice: false, tables: { numberOfTables: 3, seatsPerTable: 8 } },
  currentLevel: 2, secondsLeft: 500, isRunning: true, targetEndTime: 1000, ...over,
});

describe('what a snapshot may change on the driving console', () => {
  it("an echo of the roster does not undo a table count that is still to be sent", () => {
    const local = { ...doc().settings, tables: { numberOfTables: 2, seatsPerTable: 8 } };
    const out = mergeSettings(local, doc(), { previous: doc(), mine: false });
    expect(out.tables.numberOfTables).toBe(2);
  });

  it('takes a setting another device changed, and only that one', () => {
    const local = { ...doc().settings, enableVoice: true };
    const incoming = doc({ settings: { ...doc().settings, currency: '$' } });
    const out = mergeSettings(local, incoming, { previous: doc(), mine: false });
    expect(out.currency).toBe('$');
    expect(out.enableVoice).toBe(true);
  });

  it('learns nothing from its own writes', () => {
    const local = { ...doc().settings, currency: '€' };
    const echo = doc({ settings: { ...doc().settings, currency: '$' } });
    expect(mergeSettings(local, echo, { previous: doc(), mine: true }).currency).toBe('€');
    expect(clockIsNews(doc({ isRunning: false }), { previous: doc(), mine: true })).toBe(false);
  });

  it('takes the whole document on a first read, a takeover, or while watching', () => {
    const local = { currency: '€' } as any;
    expect(mergeSettings(local, doc(), { previous: null, mine: true }).currency).toBe('£');
    expect(clockIsNews(doc(), { previous: null, mine: true })).toBe(true);
  });

  it('any one clock field moving is the clock moving', () => {
    expect(clockIsNews(doc(), { previous: doc(), mine: false })).toBe(false);
    expect(clockIsNews(doc({ isRunning: false }), { previous: doc(), mine: false })).toBe(true);
  });

  it('a value written back as null, or in another key order, is not news', () => {
    expect(isNews({ a: null }, ['a'], { previous: {}, mine: false })).toBe(false);
    expect(isNews({ a: { x: 1, y: 2 } }, ['a'], { previous: { a: { y: 2, x: 1 } }, mine: false })).toBe(false);
  });
});
