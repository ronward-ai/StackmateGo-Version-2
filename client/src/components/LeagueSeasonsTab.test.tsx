import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

/**
 * Start Next Season leads here — the season set-up that already exists — with
 * the New Season form open, rather than creating a copy of the last season. The
 * form itself is untouched; this pins only that it can be opened straight onto.
 */
const h = vi.hoisted(() => ({ isPro: true, updateSeason: null as any, addSeason: null as any }));

vi.mock('@/hooks/useLeague', () => ({
  useLeague: () => ({ league: { id: 'L1' }, setActiveSeason: vi.fn() }),
}));
vi.mock('@/hooks/useSeasons', () => ({
  useSeasons: () => ({
    seasons: [{ id: 's1', name: 'Spring 2026', numberOfGames: 12, status: 'completed' }],
    currentSeason: { id: 's1' },
    addSeason: (...a: any[]) => h.addSeason(...a), updateSeason: (...a: any[]) => h.updateSeason(...a), deleteSeason: vi.fn(),
    formatSeasonDateRange: () => '',
  }),
}));
vi.mock('@/hooks/useSubscription', () => ({ useSubscription: () => ({ isPro: h.isPro, ensurePro: async () => h.isPro }) }));

import LeagueSeasonsTab from './LeagueSeasonsTab';

describe('LeagueSeasonsTab', () => {
  it('opens on the New Season form when Start Next Season sent the director here', () => {
    render(<LeagueSeasonsTab startNew />);
    expect(screen.getByText('Create Season')).toBeTruthy();
    expect(screen.queryByText('New Season')).toBeNull();
  });

  it('opens on the season list as it always has otherwise', () => {
    render(<LeagueSeasonsTab />);
    expect(screen.getByText('New Season')).toBeTruthy();
    expect(screen.queryByText('Create Season')).toBeNull();
  });

  // Gated exactly as the New Season button is.
  it('does not open the form for an account that cannot create seasons', () => {
    h.isPro = false;
    render(<LeagueSeasonsTab startNew />);
    expect(screen.queryByText('Create Season')).toBeNull();
    h.isPro = true;
  });

  /* December 2026: an October-December Wednesday league (13 nights) was saved
     with 12 games, because the form opened on 12 and the count from the dates
     was only applied by pressing Use. And nothing could change it afterwards. */
  it('lets the director correct a season\'s number of games', async () => {
    h.updateSeason = vi.fn(async () => {});
    render(<LeagueSeasonsTab />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit Spring 2026' }));
    const box = screen.getByLabelText('Number of games in Spring 2026') as HTMLInputElement;
    expect(box.value).toBe('12');
    fireEvent.change(box, { target: { value: '13' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(h.updateSeason).toHaveBeenCalledWith('s1', expect.objectContaining({ numberOfGames: 13, name: 'Spring 2026' })));
  });

  // Asked for alongside: rename a season, and lengthen or shorten it by date.
  it('renames a season and moves its dates from the same pencil', async () => {
    h.updateSeason = vi.fn(async () => {});
    const { container } = render(<LeagueSeasonsTab />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit Spring 2026' }));
    fireEvent.change(screen.getByLabelText('Season Name'), { target: { value: 'Spring 2026 (extended)' } });
    const dates = Array.from(container.querySelectorAll('input[type="date"]')) as HTMLInputElement[];
    fireEvent.change(dates[0], { target: { value: '2026-03-04' } });
    fireEvent.change(dates[1], { target: { value: '2026-06-24' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(h.updateSeason).toHaveBeenCalledWith('s1', {
      name: 'Spring 2026 (extended)', numberOfGames: 12, startDate: '2026-03-04', endDate: '2026-06-24',
    }));
  });

  it('refuses a blank name and half a date range', async () => {
    h.updateSeason = vi.fn(async () => {});
    const { container } = render(<LeagueSeasonsTab />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit Spring 2026' }));
    fireEvent.change(screen.getByLabelText('Season Name'), { target: { value: '  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByText('A season needs a name.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Season Name'), { target: { value: 'Spring' } });
    const dates = Array.from(container.querySelectorAll('input[type="date"]')) as HTMLInputElement[];
    fireEvent.change(dates[0], { target: { value: '2026-03-04' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByText(/both a start and an end date/)).toBeTruthy();
    expect(h.updateSeason).not.toHaveBeenCalled();
  });

  it('does not save a made-up 12 when no number was given', async () => {
    h.addSeason = vi.fn(async () => ({ id: 'new' }));
    render(<LeagueSeasonsTab startNew />);
    fireEvent.change(screen.getByPlaceholderText(/Jan/), { target: { value: 'Winter' } });
    fireEvent.click(screen.getByText('Create Season'));
    await waitFor(() => expect(h.addSeason).toHaveBeenCalled());
    expect(h.addSeason.mock.calls[0][0].numberOfGames).toBeUndefined();
  });

  it('fills the number of games from the dates and nights, until it is typed over', () => {
    const { container } = render(<LeagueSeasonsTab startNew />);
    const [from, to] = Array.from(container.querySelectorAll('input[type="date"]')) as HTMLInputElement[];
    fireEvent.change(from, { target: { value: '2026-10-01' } });
    fireEvent.change(to, { target: { value: '2026-12-31' } });
    fireEvent.click(screen.getByTitle('Wednesday'));
    const games = screen.getByPlaceholderText(/e\.g\. 12/) as HTMLInputElement;
    expect(games.value).toBe('13');
    fireEvent.change(games, { target: { value: '11' } });
    fireEvent.click(screen.getByTitle('Thursday'));
    expect(games.value).toBe('11');
  });
});
