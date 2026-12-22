import { describe, it, expect } from 'vitest';
import { createWriteGuard } from './writeGuard';

describe('createWriteGuard', () => {
  it('does not resend a payload that is still in flight', () => {
    const g = createWriteGuard();
    expect(g.shouldSend('A')).toBe(true);
    g.begin('A');
    expect(g.shouldSend('A')).toBe(false);
  });

  it('sends a change made while another write is in flight, and a change BACK', () => {
    const g = createWriteGuard();
    g.begin('A').landed();
    g.begin('B');
    // Reverted to A: the server will end on B unless A is sent again.
    expect(g.shouldSend('A')).toBe(true);
    expect(g.shouldSend('B')).toBe(false);
  });

  it('retries a write that failed or was skipped', () => {
    const g = createWriteGuard();
    g.begin('A').landed();
    g.begin('B').dropped();
    expect(g.shouldSend('B')).toBe(true);
    expect(g.shouldSend('A')).toBe(false);
    expect(g.written).toBe('A');
  });

  it('an older failure does not reopen a newer write', () => {
    const g = createWriteGuard();
    const a = g.begin('A');
    g.begin('B');
    a.dropped();
    expect(g.shouldSend('B')).toBe(false);
  });

  it('a settle from the previous game cannot reach the next one', () => {
    const g = createWriteGuard();
    const a = g.begin('A');
    g.reset();
    a.landed();
    expect(g.written).toBe('');
    expect(g.shouldSend('A')).toBe(true);
  });
});
