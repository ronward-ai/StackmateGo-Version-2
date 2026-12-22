import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import TableBalancePrompt from './TableBalancePrompt';

/** December audit, D3: the prompt lived in a tab that was not on screen. */
const field = (a: number, b: number) => [
  ...Array.from({ length: a }, (_, i) => ({ id: `a${i}`, name: `A${i}`, isActive: true, seated: true, tableAssignment: { tableIndex: 0, seatIndex: i } })),
  ...Array.from({ length: b }, (_, i) => ({ id: `b${i}`, name: `B${i}`, isActive: true, seated: true, tableAssignment: { tableIndex: 1, seatIndex: i } })),
];
const updatePlayers = vi.fn();
const t = (a: number, b: number, over: any = {}) => ({
  state: { players: field(a, b), settings: { tables: { numberOfTables: 2, seatsPerTable: 8 } } },
  updatePlayers, shouldPromptForFinalTable: () => false, tableBreakDue: () => null, ...over,
}) as any;
const up = () => screen.queryByRole('dialog') !== null;
const manual = vi.fn();

describe('TableBalancePrompt', () => {
  it('asks when the tables are two apart, and not when one apart', () => {
    const r = render(<TableBalancePrompt tournament={t(6, 5)} onManual={manual} />);
    expect(up()).toBe(false);
    r.rerender(<TableBalancePrompt tournament={t(6, 4)} onManual={manual} />);
    expect(up()).toBe(true);
  });

  it('Ignore sticks for that gap, asks for a worse one, and asks again once evened out', () => {
    const r = render(<TableBalancePrompt tournament={t(6, 4)} onManual={manual} />);
    fireEvent.click(screen.getByText('Ignore for now'));
    r.rerender(<TableBalancePrompt tournament={t(6, 4)} onManual={manual} />);
    expect(up()).toBe(false);
    r.rerender(<TableBalancePrompt tournament={t(6, 3)} onManual={manual} />);
    expect(up()).toBe(true);
    fireEvent.click(screen.getByText('Ignore for now'));
    r.rerender(<TableBalancePrompt tournament={t(5, 5)} onManual={manual} />);
    r.rerender(<TableBalancePrompt tournament={t(6, 3)} onManual={manual} />);
    expect(up()).toBe(true);
  });

  it('is silent read-only, and on the instant control is taken', () => {
    const r = render(<TableBalancePrompt tournament={t(6, 4)} readOnly onManual={manual} />);
    expect(up()).toBe(false);
    r.rerender(<TableBalancePrompt tournament={t(6, 4)} onManual={manual} />);
    expect(up()).toBe(false);
    r.rerender(<TableBalancePrompt tournament={t(6, 3)} onManual={manual} />);
    expect(up()).toBe(true);
  });

  it('stands down for the other prompts', () => {
    const r = render(<TableBalancePrompt tournament={t(6, 4)} standDown onManual={manual} />);
    expect(up()).toBe(false);
    r.rerender(<TableBalancePrompt tournament={t(6, 4, { tableBreakDue: () => 1 })} onManual={manual} />);
    expect(up()).toBe(false);
  });

  it('Random moves one player to a free chair at the short table', () => {
    render(<TableBalancePrompt tournament={t(6, 4)} onManual={manual} />);
    fireEvent.click(screen.getByText(/Random/));
    const next = updatePlayers.mock.calls.at(-1)![0];
    const seats = next.filter((p: any) => p.tableAssignment.tableIndex === 1).map((p: any) => p.tableAssignment.seatIndex);
    expect(seats).toHaveLength(5);
    expect(new Set(seats).size).toBe(5);
  });
});
