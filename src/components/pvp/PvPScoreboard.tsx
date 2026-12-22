'use client';

import { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Crosshair, Medal } from 'lucide-react';
import { usePolling } from '@/hooks/usePolling';
import type { LeaderboardPeriod } from '@/types/pvp';

const utcTimestamp = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

export interface PlayerStat {
  rank: number;
  playerId: string;
  playerName: string;
  kills: number;
  deaths: number;
  headshots: number;
  playtime: number;
  longestShot: number;
  longestShotWeapon?: string;
  lastSeen: string;
  isOnline: boolean;
}

export type RosterMode = 'all' | 'pvp-only';
type SortColumn = 'rank' | 'kills' | 'kd' | 'headshots' | 'longestShot' | 'playtime';
type SortDirection = 'asc' | 'desc';

const PERIODS: Array<[LeaderboardPeriod, string]> = [
  ['daily', '24 hours'],
  ['weekly', '7 days'],
  ['monthly', '30 days'],
  ['alltime', 'All time'],
];

const ROSTER_MODES: Array<[RosterMode, string]> = [['all', 'AI + PvP'], ['pvp-only', 'PvP only']];

const COLUMNS: Array<{ id: SortColumn; label: string } | { label: string; id?: never }> = [
  { id: 'rank', label: 'Rank' },
  { label: 'Player' },
  { id: 'kills', label: 'Kills / deaths' },
  { id: 'kd', label: 'K/D' },
  { id: 'headshots', label: 'Headshots' },
  { id: 'longestShot', label: 'Longest shot' },
  { id: 'playtime', label: 'Playtime' },
  { label: 'Status' },
];

function calculateKD(player: PlayerStat) {
  return player.deaths ? player.kills / player.deaths : player.kills;
}

function sortValue(player: PlayerStat, column: SortColumn) {
  return column === 'kd' ? calculateKD(player) : player[column];
}

export function PvPScoreboard({
  players, period, onPeriodChange, rosterMode, onRosterModeChange, emptyMessage = 'No player activity recorded for this period.',
}: {
  players: PlayerStat[];
  period: LeaderboardPeriod;
  onPeriodChange: (period: LeaderboardPeriod) => void;
  rosterMode: RosterMode;
  onRosterModeChange: (mode: RosterMode) => void;
  emptyMessage?: string;
}) {
  const [sort, setSort] = useState<{ column: SortColumn; direction: SortDirection }>({ column: 'kills', direction: 'desc' });
  const sortedPlayers = useMemo(() => [...players].sort((a, b) => {
    const delta = sortValue(a, sort.column) - sortValue(b, sort.column);
    return sort.direction === 'asc' ? delta : -delta;
  }), [players, sort]);

  function changeSort(column: SortColumn) {
    setSort((previous) => ({
      column,
      direction: previous.column === column && previous.direction === 'desc' ? 'asc' : 'desc',
    }));
  }

  return (
    <div className="pvp-board">
      <div className="pvp-board-toolbar">
        <div className="pvp-control-group tabs" role="group" aria-label="Reporting period">
          {PERIODS.map(([key, label]) => (
            <button key={key} type="button" aria-pressed={period === key} aria-controls="pvp-standings" onClick={() => onPeriodChange(key)}>{label}</button>
          ))}
        </div>
        <div className="pvp-control-group tabs" role="group" aria-label="Roster mode">
          {ROSTER_MODES.map(([key, label]) => (
            <button key={key} type="button" aria-pressed={rosterMode === key} aria-controls="pvp-standings" onClick={() => onRosterModeChange(key)}>{label}</button>
          ))}
        </div>
      </div>

      <div id="pvp-standings" className="pvp-table-viewport" tabIndex={0} role="region" aria-label="Scrollable player standings">
        <table className="pvp-table" aria-label="Ranked players">
          <thead>
            <tr>{COLUMNS.map(({ id, label }) => {
              const active = id === sort.column;
              const Arrow = sort.direction === 'asc' ? ChevronUp : ChevronDown;
              return (
                <th key={label} scope="col" aria-sort={active ? sort.direction === 'asc' ? 'ascending' : 'descending' : undefined}>
                  {id ? <button type="button" onClick={() => changeSort(id)}>{label}{active && <Arrow size={13} aria-hidden="true" />}</button> : label}
                </th>
              );
            })}</tr>
          </thead>
          <tbody>
            {sortedPlayers.length === 0 ? (
              <tr><td colSpan={COLUMNS.length} className="pvp-empty">{emptyMessage}</td></tr>
            ) : sortedPlayers.map((player) => (
              <tr key={player.playerId}>
                <td><span className="pvp-rank" data-podium={player.rank <= 3}>{String(player.rank).padStart(2, '0')}</span></td>
                <td>
                  <div className="pvp-player">
                    <span aria-hidden="true">{player.playerName.slice(0, 2).toUpperCase()}</span>
                    <div><strong>{player.playerName}</strong><small>ID {player.playerId.slice(0, 8)}</small></div>
                  </div>
                </td>
                <td><strong>{player.kills}</strong><small> / {player.deaths}</small></td>
                <td><strong>{calculateKD(player).toFixed(2)}</strong></td>
                <td>{player.headshots}<small> / {player.kills ? Math.round(player.headshots / player.kills * 100) : 0}%</small></td>
                <td title={player.longestShotWeapon}>{player.longestShot > 0 ? player.longestShot.toFixed(1) + ' m' : '—'}</td>
                <td>{(player.playtime / 60).toFixed(1)} h</td>
                <td><span className="pvp-player-status" data-online={player.isOnline} title={'Last seen ' + player.lastSeen}>{player.isOnline ? 'Online' : 'Offline'}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {sortedPlayers.length > 0 && <p className="pvp-count">{sortedPlayers.length} ranked {sortedPlayers.length === 1 ? 'player' : 'players'}</p>}
    </div>
  );
}

export interface MarksmanRow {
  rank: number;
  playerId: string;
  playerName: string;
  distance: number;
  weapon: string;
  victim: string;
  ts: number;
}

interface LongestShotInfo {
  distance: number;
  killerName: string;
  victimName: string;
  weapon: string;
  ts: number;
  serverId: string;
}

export function MarksmanshipPanel({ record, marksmen, emptyMessage }: { record: LongestShotInfo | null; marksmen: MarksmanRow[]; emptyMessage?: string }) {
  return (
    <>
      <section className="pvp-record" aria-labelledby="pvp-record-title">
        <div className="pvp-side-heading"><Crosshair size={17} aria-hidden="true" /><h2 id="pvp-record-title">Longest shot</h2></div>
        {record ? (
          <>
            <p className="pvp-record-number">{record.distance.toFixed(1)} <span>m</span></p>
            <dl className="pvp-record-details">
              <div><dt>Player</dt><dd>{record.killerName}</dd></div>
              <div><dt>Opponent</dt><dd>{record.victimName}</dd></div>
              <div><dt>Weapon</dt><dd>{record.weapon}</dd></div>
              <div><dt>Recorded</dt><dd><time dateTime={new Date(record.ts).toISOString()}>{utcTimestamp.format(record.ts)} UTC</time></dd></div>
            </dl>
          </>
        ) : <p className="pvp-record-empty">{emptyMessage ?? 'No long-range engagements recorded for this period.'}</p>}
      </section>
      <section className="pvp-side-card" aria-labelledby="pvp-marksmen-title">
        <div className="pvp-side-heading"><Medal size={17} aria-hidden="true" /><h2 id="pvp-marksmen-title">Top marksmen</h2></div>
        {marksmen.length ? (
          <ol className="pvp-marksmen">
            {marksmen.map((row) => (
              <li key={row.playerId}>
                <span className="pvp-rank" data-podium={row.rank <= 3}>{String(row.rank).padStart(2, '0')}</span>
                <div><strong>{row.playerName}</strong><small>{row.weapon} · vs {row.victim}</small></div>
                <strong>{row.distance.toFixed(1)} m</strong>
              </li>
            ))}
          </ol>
        ) : <p className="pvp-side-empty">{emptyMessage ?? 'No marksman records available.'}</p>}
      </section>
    </>
  );
}

export function SummaryStrip({ totalKills, playersOnline, avgKD, eventCount }: {
  totalKills?: number;
  playersOnline?: number;
  avgKD: string;
  eventCount?: number;
}) {
  const stats = [
    ['Confirmed kills', totalKills?.toLocaleString()],
    ['Average K/D', avgKD],
    ['Players online', playersOnline?.toLocaleString()],
    ['Events logged', eventCount?.toLocaleString()],
  ];

  return (
    <dl className="pvp-kpis">
      {stats.map(([label, value]) => (
        <div key={label}><dt>{label}</dt><dd>{value ?? '—'}</dd></div>
      ))}
    </dl>
  );
}

export interface KillFeedEntry {
  id: string;
  ts: number;
  killerName: string;
  victimName: string;
  weapon: string;
  distance: number | null;
  headshot: boolean;
}

function relativeAge(ts: number, now: number | null) {
  if (now === null) return utcTimestamp.format(ts) + ' UTC';
  const seconds = Math.max(0, Math.floor((now - ts) / 1000));
  if (seconds < 60) return 'Just now';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return minutes + 'm ago';
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? hours + 'h ago' : Math.floor(hours / 24) + 'd ago';
}

export function KillFeed({ entries, emptyMessage }: { entries: KillFeedEntry[]; emptyMessage?: string }) {
  const [now, setNow] = useState<number | null>(null);
  usePolling(() => setNow(Date.now()), 30_000);

  return (
    <section className="pvp-feed" aria-labelledby="pvp-feed-title">
      <header><h2 id="pvp-feed-title">Recent engagements</h2>{entries.length > 0 && <span>Last {entries.length}</span>}</header>
      {entries.length ? (
        <ul className="pvp-feed-list">
          {entries.map((entry) => {
            const selfElimination = entry.killerName === entry.victimName;
            const melee = entry.distance === null || entry.weapon.toLowerCase().includes('melee');
            return (
              <li key={entry.id}>
                <div>
                  <strong>{entry.killerName}</strong>
                  {selfElimination ? ' was eliminated with ' : <> eliminated <strong>{entry.victimName}</strong> with </>}
                  <strong>{entry.weapon}</strong>
                  {entry.headshot && <span className="pvp-feed-tag">Headshot</span>}
                  {melee && <span className="pvp-feed-tag">Melee</span>}
                </div>
                <div>
                  {entry.distance !== null && <strong>{entry.distance.toFixed(1)} m</strong>}
                  <time dateTime={new Date(entry.ts).toISOString()} title={utcTimestamp.format(entry.ts) + ' UTC'}>{relativeAge(entry.ts, now)}</time>
                </div>
              </li>
            );
          })}
        </ul>
      ) : <p className="pvp-side-empty">{emptyMessage ?? 'No confirmed kills logged for this period.'}</p>}
    </section>
  );
}
