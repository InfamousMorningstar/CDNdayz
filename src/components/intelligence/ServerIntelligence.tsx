"use client";

import { useEffect, useState } from 'react';
import { ChevronDown, Radio, ArrowUpRight } from 'lucide-react';
import { servers } from '@/lib/servers';
import type { activitySummary } from '@/lib/population-engine';
import { TIME_RANGE_OPTIONS, type ServerAnalytics, type TimeRange } from '@/types/intelligence';
import { PopulationChart } from './PopulationChart';

type Activity = ReturnType<typeof activitySummary>;
type Report = {
  analytics: ServerAnalytics;
  generatedAt: number;
  activity: Activity;
  compareRows: {
    serverId: string;
    serverName: string;
    latest: Activity['latest'];
    coverage: number;
    avgPlayers: number | null;
    peakPlayers: number | null;
  }[];
};

const ranges = { '6h': '6 hours', '1d': '24 hours', '7d': '7 days', '30d': '30 days', '90d': '90 days', '6m': '6 months', '1y': 'year' };
const hour = (h: number) => String(h).padStart(2, '0') + ':00';
// Log-fed readings (adm) arrive every few minutes; the GitHub-cron query
// collector is often 10-30 minutes late, so give it a wider window.
const fresh = (latest: { ts: number; source?: string }, now: number) =>
  now - latest.ts <= (latest.source === 'adm' ? 12 : 45) * 60_000;

function Patterns({ data }: { data: ServerAnalytics }) {
  const [hover, setHover] = useState('');
  const { cells } = data.heatmapData;
  const maximum = Math.max(1, ...cells.map(c => c.avgPlayers ?? 0));
  return (
    <section className="si-patterns">
      <h3>Weekly rhythm</h3>
      <p>{data.busiestHour !== null && data.quietestHour !== null && data.busiestHour !== data.quietestHour
        ? 'Busiest around ' + hour(data.busiestHour) + ' UTC. Quieter around ' + hour(data.quietestHour) + ' UTC.'
        : 'Stronger greens indicate more players.'}</p>
      <div className="si-grid">
        <span />
        {Array.from({ length: 24 }, (_, h) => <small key={h}>{h % 4 === 0 ? hour(h).slice(0, 2) : ''}</small>)}
        {['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map((day, i) => (
          <div key={day} className="si-day">
            <small>{day}</small>
            {cells.filter(c => c.day === (i + 1) % 7).map(c => {
              const label = day + ' ' + hour(c.hour) + ' UTC · ' + (c.avgPlayers === null ? 'No reading' : c.avgPlayers + ' players on average');
              const intensity = c.avgPlayers === null ? 0 : Math.round(15 + 85 * c.avgPlayers / maximum);
              return <span key={c.hour} title={label} aria-label={label} role="img"
                onPointerEnter={() => setHover(label)} onPointerDown={() => setHover(label)}
                style={{ background: 'color-mix(in srgb, var(--v2-online) ' + intensity + '%, var(--v2-subtle))' }} />;
            })}
          </div>
        ))}
      </div>
      <small>{hover || 'Average players by hour · UTC'}</small>
      {data.forecast.length > 0 && <>
        <h3>Next six hours</h3>
        <p>Estimated players from past readings at the same hour in UTC.</p>
        <div className="si-outlook">{data.forecast.map(point =>
          <div key={point.hourOffset}><small>{point.label}</small><strong>{point.predictedPlayers}</strong></div>
        )}</div>
      </>}
    </section>
  );
}

function Dashboard({ report, now, choose }: { report: Report; now: number; choose: (id: string) => void }) {
  const { analytics: a, activity, compareRows, generatedAt } = report;
  const { latest, joins, leaves, intervals } = activity;
  const age = latest ? Math.max(0, Math.floor((now - latest.ts) / 60_000)) : 0;
  const stale = latest && !fresh(latest, now);
  const stamp = latest && new Date(latest.ts).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const current = latest?.status === 'online' && !stale;
  const observed = a.dataPointCount > 0;
  const showPatterns = a.heatmapData.hasEnoughData && !['6h','1d'].includes(a.timeRange);
  return (
    <>
      <div className="si-card">
        <div className="si-row">
          <h3>Population</h3>
          {latest && <small className="si-source" title={stamp ?? ''}>
            <Radio size={15} aria-hidden className={current ? 'si-accent' : ''} />
            {latest.source === 'adm' ? 'Server log' : 'Server query'} · {age < 1 ? 'Just now' : age < 60 ? age + ' min ago' : stamp}
          </small>}
        </div>
        <dl className="si-stats">
          <div><dt>Latest count</dt><dd className={current ? 'si-accent' : ''}>{current ? latest.players : '—'}
            {current && latest.capacity > 0 && <small> / {latest.capacity}</small>}</dd></div>
          <div><dt>Average</dt><dd>{observed ? a.avgPlayers : '—'}</dd></div>
          <div><dt>Peak</dt><dd>{observed ? a.peakPlayers : '—'}</dd></div>
          <div><dt>Low</dt><dd>{observed ? a.lowestPlayers : '—'}</dd></div>
        </dl>
        {stale && <p role="status">Readings are delayed. Check the directory for current availability.</p>}
        {latest && !stale && latest.status !== 'online' && <p>Last reported {latest.status}.</p>}
        {observed ? <>
          <PopulationChart analytics={a} end={generatedAt} />
          <div className="si-row si-caption">
            <small>Local time · Dashed line shows the average</small>
            <small title="Share of expected five-minute readings with a player count">{a.dataPointCount.toLocaleString()} readings · {a.coverage}% coverage</small>
          </div>
        </> : <p className="si-empty">No player counts for this period. Try a longer range or another server.</p>}
        {a.trendDirection !== 'insufficient' && a.coverage >= 50 && (
          <p>{a.trendDirection === 'stable' ? 'Average player counts held steady across both halves of this period.'
            : 'Average player counts ' + (a.trendDirection === 'up' ? 'rose ' : 'fell ') + a.trendPercent + '% between the first and second halves of this period.'}</p>
        )}
        {intervals > 0 && <div className="si-row si-flow">
          <div><h4>Last hour</h4><small>{intervals} of 12 five-minute intervals reported</small></div>
          <div><strong className="si-accent">+{joins}</strong> joined</div>
          <div><strong>−{leaves}</strong> left</div>
        </div>}
      </div>
      <div className={showPatterns ? 'si-lower si-split' : 'si-lower'}>
        {showPatterns && <Patterns data={a} />}
        <section className="si-compare">
          <h3>Across the network</h3>
          <p>Compare the last {ranges[a.timeRange]}. Select a server to see its history.</p>
          <div className="si-line"><span>Server</span><span>Latest</span><span>Avg</span><span>Peak</span></div>
          {compareRows.map(row =>
            <button type="button" className="si-line" key={row.serverId} aria-pressed={row.serverId === a.serverId}
              onClick={() => choose(row.serverId)}>
              <span>{row.serverName} <ArrowUpRight size={13} aria-hidden /></span>
              <span>{row.latest?.status === 'online' && fresh(row.latest, now) ? row.latest.players : '—'}</span>
              <span>{row.avgPlayers ?? '—'}</span><span>{row.peakPlayers ?? '—'}</span>
            </button>)}
        </section>
      </div>
    </>
  );
}

export function ServerIntelligence() {
  const [server, setServer] = useState(servers[0].id);
  const [range, setRange] = useState<TimeRange>('1d');
  const [report, setReport] = useState<Report>();
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [now, setNow] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let busy = false;
    async function refresh() {
      if (busy || document.hidden) return;
      busy = true;
      setNow(Date.now());
      try {
        const response = await fetch('/api/population/intelligence?' + new URLSearchParams({ serverId: server, range }),
          { signal: controller.signal });
        if (!response.ok) throw new Error();
        const next = await response.json();
        if (!controller.signal.aborted) {
          setReport(next);
          setFailed(false);
        }
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      } finally {
        busy = false;
      }
    }
    refresh();
    const timer = setInterval(refresh, 60_000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      controller.abort();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [server, range, retry]);

  const selected = report?.analytics.serverId === server && report.analytics.timeRange === range ? report : null;
  return (
    <section id="server-intelligence" className="si" aria-labelledby="intelligence-heading">
      <h2 id="intelligence-heading">Server intelligence</h2>
      <div className="si-row si-tools">
        <label><select aria-label="Server" value={server} onChange={e => setServer(e.target.value)}>
          {servers.map(item => <option value={item.id} key={item.id}>{item.name}</option>)}
        </select><ChevronDown size={17} aria-hidden /></label>
        <div role="group" aria-label="Time range">{TIME_RANGE_OPTIONS.map(item =>
          <button type="button" key={item.value} aria-pressed={range === item.value}
            onClick={() => setRange(item.value)}>{item.label}</button>)}</div>
      </div>
      {failed && <p role="alert">Couldn’t refresh server history. <button onClick={() => { setRetry(n => n + 1); setFailed(false); }}>Try again</button></p>}
      {selected ? <Dashboard key={server + range} report={selected} now={now} choose={id => {
        setServer(id);
        document.getElementById('server-intelligence')?.scrollIntoView({ block: 'start' });
      }} /> : !failed && <p role="status" className="si-empty">Loading player counts…</p>}
    </section>
  );
}
