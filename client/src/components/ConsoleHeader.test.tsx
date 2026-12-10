import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: null, isAnonymous: false, logout: vi.fn() }) }));
vi.mock('@/components/AuthModal', () => ({ AuthModal: () => null }));
vi.mock('@/hooks/useIsOffscreen', () => ({ useIsOffscreen: () => ({ ref: { current: null }, offscreen: false }) }));

import ConsoleHeader from './ConsoleHeader';

/**
 * December audit: on a 390px phone, once the timer card scrolled away, the bar
 * held the wordmark, the level, the clock, the chip and the avatar. That was
 * wider than the row, and the clock (which cannot shrink) was painted over the
 * status chip, the "Not syncing" warning included. The clock branch hides the
 * wordmark below sm, and clips rather than spills.
 */
describe('ConsoleHeader on a phone', () => {
  it('keeps the wordmark while there is no clock', () => {
    render(<ConsoleHeader />);
    expect(screen.getByAltText('StackMate Go').className).not.toContain('hidden');
  });

  it('gives the wordmark’s room to the clock below sm', () => {
    render(<ConsoleHeader clock="07:42" levelLabel="Level 5" syncBlocked />);
    const mark = screen.getByAltText('StackMate Go');
    expect(mark.className).toMatch(/(^|\s)hidden(\s|$)/);
    expect(mark.className).toContain('sm:block');
    const clockBox = screen.getByText('07:42').parentElement!;
    expect(clockBox.className).toContain('overflow-hidden');
    expect(clockBox.className).toContain('whitespace-nowrap');
  });
});
