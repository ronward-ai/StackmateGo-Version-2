import { ordinal } from '@/lib/ordinal';
import { gameCells, summaryFigures, type SeasonGameRow, type SeasonSummary } from '@/lib/playerSeason';
import ExportSheet from './ExportSheet';
import { RANK_INK, SHEET, SHEET_TYPE, SHEET_WIDTH, headCellStyle, rowStyle } from './exportStyle';

/**
 * One player's season, as a picture: the card behind their name in the standings.
 *
 * Handed the card's own rows and summary, and spelled by the same two functions,
 * so the picture cannot say something the card did not.
 */
interface PlayerSeasonSheetProps {
  playerName: string;
  seasonName?: string;
  rows: SeasonGameRow[];
  summary: SeasonSummary;
  currencySymbol: string;
}

const PLACE_INK: Record<number, string> = { 1: RANK_INK.gold, 2: RANK_INK.silver, 3: RANK_INK.bronze };

export default function PlayerSeasonSheet({ playerName, seasonName, rows, summary, currencySymbol }: PlayerSeasonSheetProps) {
  const cell: React.CSSProperties = {
    padding: '8px 10px',
    fontSize: SHEET_TYPE.cell,
    borderBottom: `1px solid ${SHEET.rule}`,
    whiteSpace: 'nowrap',
  };

  return (
    <ExportSheet
      title={playerName}
      subtitle={[seasonName, `${summary.games} game${summary.games === 1 ? '' : 's'} played`].filter(Boolean).join(' · ')}
      width={SHEET_WIDTH.player}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, marginBottom: 18 }}>
        {summaryFigures(summary, currencySymbol).map(({ label, value }) => (
          <div key={label}>
            <div className="font-mono" style={{ fontSize: SHEET_TYPE.name, fontWeight: 700, color: SHEET.ink }}>{value}</div>
            <div style={{ fontSize: SHEET_TYPE.head, color: SHEET.inkDim, marginTop: 2 }}>{label}</div>
          </div>
        ))}
      </div>
      <table style={{ width: '100%', borderCollapse: 'collapse', background: SHEET.row, borderRadius: 8, overflow: 'hidden' }}>
        <thead>
          <tr style={{ background: SHEET.band }}>
            <th style={headCellStyle('left')}>Date</th>
            <th style={headCellStyle('left')}>Finish</th>
            <th style={headCellStyle('right')}>Points</th>
            <th style={headCellStyle('right')}>Hits</th>
            <th style={headCellStyle('right')}>Net</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => {
            const { date, net } = gameCells(row, currencySymbol);
            const medal = row.position ? PLACE_INK[row.position] : undefined;
            const figure: React.CSSProperties = { ...cell, textAlign: 'right', color: SHEET.ink };
            return (
              <tr key={row.id} style={rowStyle(i)}>
                <td style={{ ...cell, color: SHEET.ink }}>{date}</td>
                <td style={{ ...cell, color: medal ?? SHEET.ink, fontWeight: medal ? 700 : 500 }}>
                  {row.position ? ordinal(row.position) : '—'}
                  {row.totalPlayers ? <span style={{ color: SHEET.inkDim, fontWeight: 400 }}> of {row.totalPlayers}</span> : null}
                </td>
                <td className="font-mono" style={figure}>{row.points}</td>
                <td className="font-mono" style={figure}>{row.hits}</td>
                <td className="font-mono" style={{ ...figure, color: row.net > 0 ? '#4ADE80' : SHEET.inkDim }}>{net}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </ExportSheet>
  );
}
