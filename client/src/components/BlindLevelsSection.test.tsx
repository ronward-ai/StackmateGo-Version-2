import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useState } from 'react';

vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: null, isAnonymous: false }) }));
vi.mock('@/hooks/useTournamentTemplates', () => ({ useTournamentTemplates: () => ({ templates: [], blindTemplates: [], savedTemplates: [] }) }));
import BlindLevelsSection from './BlindLevelsSection';
import BuyInSection from './BuyInSection';

const updateBlindLevel = vi.fn();
const setup = (settings = {}) => render(<BlindLevelsSection tournament={{
  state: { levels: [{ small: 25, big: 50, duration: 900 }, { small: 0, big: 0, duration: 600, isBreak: true }, { small: 50, big: 100, duration: 900 }], currentLevel: 0, players: [], settings, isRunning: true },
  updateBlindLevel, addBlindLevel: vi.fn(), removeLevel: vi.fn(), addBreak: vi.fn(), setBlindLevels: vi.fn(), updateSettings: vi.fn(),
} as any} />);
beforeEach(() => updateBlindLevel.mockClear());

/** December audit, D27. */
describe("a level's minutes", () => {
  it('clearing the box to type a new number changes nothing until it is left', () => {
    setup();
    const box = screen.getByLabelText('Level 1 minutes');
    fireEvent.change(box, { target: { value: '' } });
    fireEvent.change(box, { target: { value: '2' } });
    expect(updateBlindLevel).not.toHaveBeenCalled();
    fireEvent.change(box, { target: { value: '20' } });
    fireEvent.blur(box);
    expect(updateBlindLevel.mock.calls).toEqual([[0, { duration: 1200 }]]);
  });

  it('tapping in and out, or leaving it empty, changes nothing', () => {
    setup();
    const box = screen.getByLabelText('Level 1 minutes') as HTMLInputElement;
    fireEvent.focus(box); fireEvent.blur(box);
    fireEvent.change(box, { target: { value: '' } });
    fireEvent.blur(box);
    expect(updateBlindLevel).not.toHaveBeenCalled();
    expect(box.value).toBe('15');
  });

  it('Sync Level Durations leaves the breaks alone', () => {
    setup({ applyDurationToAll: true });
    const box = screen.getByLabelText('Level 1 minutes');
    fireEvent.change(box, { target: { value: '20' } });
    fireEvent.blur(box);
    expect(updateBlindLevel.mock.calls.map(c => c[0])).toEqual([0, 2]);
  });
});

/** December audit, D5: the payout boxes wrote straight into tournament state. */
describe('a payout percentage', () => {
  it('does not touch the live payouts, or other unsaved edits, before Apply', () => {
    const prizeStructure = { buyIn: 10, manualPayouts: [{ position: 1, percentage: 60 }, { position: 2, percentage: 40 }] };
    const Page = () => {
      const [, bump] = useState(0);
      return <><button onClick={() => bump(n => n + 1)}>render</button><BuyInSection tournament={{ state: { players: [], settings: {}, prizeStructure }, updateSettings: vi.fn(), updatePrizeStructure: vi.fn() } as any} /></>;
    };
    render(<Page />);
    fireEvent.change(screen.getByLabelText('Buy-in Amount'), { target: { value: '25' } });
    fireEvent.change(screen.getByLabelText('1st place, percentage of the pool'), { target: { value: '7' } });
    fireEvent.click(screen.getByText('render'));
    expect(prizeStructure.manualPayouts[0].percentage).toBe(60);
    expect((screen.getByLabelText('Buy-in Amount') as HTMLInputElement).value).toBe('25');
    expect((screen.getByLabelText('1st place, percentage of the pool') as HTMLInputElement).value).toBe('7');
  });
});
