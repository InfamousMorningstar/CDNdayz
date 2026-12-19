'use client';

import { useEffect, useState } from 'react';
import { Clock3, Radio } from 'lucide-react';
import { DepthScene } from '@/components/motion/DepthScene';
import {
  KillFeed,
  MarksmanshipPanel,
  PvPScoreboard,
  SummaryStrip,
  type KillFeedEntry,
  type MarksmanRow,
  type PlayerStat,
  type RosterMode,
} from '@/components/pvp/PvPScoreboard';
import { usePolling } from '@/hooks/usePolling';
import type { LeaderboardPeriod, PlayerAggregate, LongestShotRecord } from '@/types/pvp';
import './scoreboard.css';

interface StatsResponse {
  period: LeaderboardPeriod;
  generatedAt: number;
  eventCount: number;
  players: Array<PlayerAggregate & { rank: number }>;
  playersPvPOnly: Array<PlayerAggregate & { rank: number }>;
  overall: {
    totalKills: number;
    totalKillsPvPOnly: number;
    playersOnline: number;
    longestShot: Omit<LongestShotRecord, 'killerId'> | null;
  };
  topMarksmen: MarksmanRow[];
  recentKills: KillFeedEntry[];
}

function aggregateToStat(player: PlayerAggregate & { rank: number }): PlayerStat {
  return {
    rank: player.rank,
    playerId: player.playerId,
    playerName: player.playerName,
    kills: player.kills,
    deaths: player.deaths,
    headshots: player.headshots,
    playtime: player.playtime,
    longestShot: player.longestShot,
    longestShotWeapon: player.longestShotWeapon,
    lastSeen: new Date(player.lastSeenTs).toLocaleString(),
    isOnline: player.isOnline,
  };
}

const utcClock = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
});
const utcDate = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', dateStyle: 'medium' });

function ZuluClock() {
  const [now, setNow] = useState<number | null>(null);

  usePolling(() => setNow(Date.now()), 1000);

  return (
    <span className="pvp-clock"><Clock3 size={15} aria-hidden="true" />{now === null ? '--:--:--' : utcDate.format(now) + ' · ' + utcClock.format(now)} UTC</span>
  );
}

export function ScoreboardClient() {
  const [period, setPeriod] = useState<LeaderboardPeriod>('weekly');
  const [rosterMode, setRosterMode] = useState<RosterMode>('all');
  const [response, setResponse] = useState<StatsResponse | null>(null);
  const [failedPeriod, setFailedPeriod] = useState<LeaderboardPeriod | null>(null);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let busy = false;

    async function loadStats() {
      // A slow response must not land after a newer one.
      if (busy) return;
      busy = true;
      try {
        // Use the API's shared cache for leaderboard snapshots.
        const res = await fetch('/api/pvp/stats?period=' + period + '&limit=50', { signal: controller.signal });
        if (!res.ok) throw new Error('status ' + res.status);
        const data: StatsResponse = await res.json();
        if (!controller.signal.aborted) {
          setResponse(data);
          setFailedPeriod(null);
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          console.error('[pvp-scoreboard] stats fetch failed:', error);
          setFailedPeriod(period);
        }
      } finally {
        busy = false;
      }
    }

    void loadStats();
    const timer = setInterval(() => { if (!document.hidden) void loadStats(); }, 60_000);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [period, retry]);

  // A failed refresh keeps the last good standings, whose time is shown.
  const data = response?.period === period ? response : null;
  const refreshFailed = failedPeriod === period;
  const hasError = !data && refreshFailed;
  const isLoading = !data && !hasError;
  const pending = isLoading ? 'Loading…' : hasError ? 'Unavailable for this period.' : undefined;
  const players = (rosterMode === 'all' ? data?.players : data?.playersPvPOnly)?.map(aggregateToStat) ?? [];
  const stats = data?.overall;
  const totalKills = rosterMode === 'all' ? stats?.totalKills : stats?.totalKillsPvPOnly;
  const avgKD = players.length
    ? (players.reduce((sum, player) => sum + (player.deaths ? player.kills / player.deaths : player.kills), 0) / players.length).toFixed(2)
    : '—';

  return (
    <div className="pvp-page" data-page-design="pvp">
      <header className="pvp-hero">
        <div className="v2-shell pvp-hero-content">
          <div className="pvp-hero-copy">
            <p className="pvp-source"><Radio size={16} aria-hidden="true" /> CDN server telemetry</p>
            <h1>PvP<br />scoreboard.</h1>
            <p>Player standings, marksmanship records, and recent engagements from reporting DayZ servers.</p>
            <ZuluClock />
          </div>

          <DepthScene className="pvp-broadcast-scene" aria-hidden="true">
            <div className="pvp-broadcast-frame">
              <div className="pvp-broadcast-back" />
              <div className="pvp-broadcast-screen" />
              <div className="pvp-broadcast-bracket" />
            </div>
          </DepthScene>
        </div>
      </header>

      <div className="v2-shell pvp-workspace">
        <SummaryStrip totalKills={totalKills} playersOnline={stats?.playersOnline} avgKD={avgKD} eventCount={data?.eventCount} />
        <div className="pvp-workspace-header">
          <h2 id="pvp-standings-title">Player standings</h2>
          <p className="pvp-update" role="status">
            {isLoading ? 'Loading standings…' : hasError ? 'Standings could not be loaded.' : data && (refreshFailed ? 'Could not refresh. Showing standings from ' : 'Updated ') + utcClock.format(data.generatedAt) + ' UTC'}
          </p>
          {refreshFailed && (
            <button className="pvp-retry" type="button" onClick={() => {
              setFailedPeriod(null);
              setRetry((attempt) => attempt + 1);
            }}>Try again</button>
          )}
        </div>
        <div className="pvp-workspace-grid" aria-busy={isLoading}>
          <section className="pvp-standings" aria-labelledby="pvp-standings-title">
            <PvPScoreboard
              players={players}
              period={period}
              onPeriodChange={(nextPeriod) => {
                if (period === nextPeriod) return;
                setFailedPeriod(null);
                setPeriod(nextPeriod);
              }}
              rosterMode={rosterMode}
              onRosterModeChange={setRosterMode}
              emptyMessage={pending}
            />
            <KillFeed entries={data?.recentKills ?? []} emptyMessage={pending} />
          </section>

          <aside className="pvp-sidebar" aria-label="Marksmanship records">
            <MarksmanshipPanel record={stats?.longestShot ?? null} marksmen={data?.topMarksmen ?? []} emptyMessage={pending} />
          </aside>
        </div>
      </div>
    </div>
  );
}
