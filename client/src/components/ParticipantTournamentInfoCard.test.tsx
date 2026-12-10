import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import ParticipantTournamentInfoCard from './ParticipantTournamentInfoCard';

/**
 * October audit, M17: the prize-pool breakdown on a player's phone listed the
 * buy-ins, rebuys, add-ons and fee — and a total that included re-entries it
 * never listed, so the lines did not add up to the figure under them.
 */
describe('ParticipantTournamentInfoCard prize pool', () => {
  it('lists re-entries, so the breakdown adds up to its total', () => {
    render(<ParticipantTournamentInfoCard tournament={{
      players: [
        { id: 'a', name: 'Amy', isActive: true },
        { id: 'b', name: 'Bob', isActive: true },
        { id: 'c', name: 'Cat', isActive: true, reEntries: 2 },
      ],
      prizeStructure: { buyIn: 10, allowReEntry: true, manualPayouts: [{ position: 1, percentage: 100 }] },
      settings: { currency: '£' },
    }} />);
    expect(screen.getByText('Re-entries (2×)')).toBeTruthy();
    // Buy-ins 30 + re-entries 20 = 50, with nothing else in the pool.
    expect(screen.getAllByText('£20').length).toBeGreaterThan(0);
    expect(screen.getAllByText('£50').length).toBeGreaterThan(0);
  });
});

// October audit, M9: a season with no game count is not "of 12".
describe('ParticipantTournamentInfoCard season line', () => {
  const doc = (numberOfGames?: number) => ({
    players: [{ id: 'a', name: 'Amy', isActive: true }, { id: 'b', name: 'Bob', isActive: true }],
    prizeStructure: { buyIn: 10, manualPayouts: [] },
    settings: { isSeasonTournament: true, seasonName: 'Spring', gameNumber: 4, numberOfGames },
  });

  it('says only the game number when the season sets no count', () => {
    render(<ParticipantTournamentInfoCard tournament={doc()} />);
    expect(screen.getByText(/Spring · Game 4/)).toBeTruthy();
    expect(screen.queryByText(/of 12/)).toBeNull();
  });

  it('still says "of N" when the season has one', () => {
    render(<ParticipantTournamentInfoCard tournament={doc(13)} />);
    expect(screen.getByText(/Game 4 of 13/)).toBeTruthy();
  });
});

// October audit, correctness debt: a structure that kept its percentages in
// `structure` showed players no payouts at all.
describe('ParticipantTournamentInfoCard payouts', () => {
  it('reads payouts from an older structure too', () => {
    render(<ParticipantTournamentInfoCard tournament={{
      players: [{ id: 'a', name: 'Amy', isActive: true }, { id: 'b', name: 'Bob', isActive: true }],
      prizeStructure: { buyIn: 10, structure: [{ position: 1, percentage: 70 }, { position: 2, percentage: 30 }] },
      settings: { currency: '£' },
    } as any} />);
    expect(screen.getByText('Payouts')).toBeTruthy();
    expect(screen.getAllByText('£14').length).toBeGreaterThan(0);
  });
});

// December audit: the details were tinted, bordered tiles inside the card, with
// a hand-kept copy in the director's card; and the collapse control was a bare
// 16px icon with no name.
describe('ParticipantTournamentInfoCard structure', () => {
  const doc = {
    players: [{ id: 'a', name: 'Amy', isActive: true }, { id: 'b', name: 'Bob', isActive: true }],
    prizeStructure: { buyIn: 10, allowRebuys: true, manualPayouts: [{ position: 1, percentage: 100 }] },
    settings: { currency: '£' },
  };

  it('draws the details as groups, not tiles in a card', () => {
    const { container } = render(<ParticipantTournamentInfoCard tournament={doc} />);
    expect(screen.getByRole('heading', { name: 'Prize Pool' })).toBeTruthy();
    expect(container.querySelectorAll('[class*="-400/5"]').length).toBe(0);
  });

  it('names the collapse control and says whether it is open', () => {
    render(<ParticipantTournamentInfoCard tournament={doc} />);
    const btn = screen.getByRole('button', { name: 'Collapse tournament info' });
    expect(btn.getAttribute('aria-expanded')).toBe('true');
  });

  it('spells money in the money token, not a raw hue', () => {
    const { container } = render(<ParticipantTournamentInfoCard tournament={doc} />);
    expect(container.querySelector('.text-money')).toBeTruthy();
    expect(container.innerHTML).not.toMatch(/(text|bg|border)-(yellow|gray|amber|green|teal|orange)-\d/);
  });
});
