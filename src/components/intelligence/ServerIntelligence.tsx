"use client";

import { useEffect, useState } from 'react';
import { ChevronDown, Radio } from 'lucide-react';
import { servers } from '@/lib/servers';
import { averageLabel, isFresh } from '@/lib/population-local';
import { TIME_RANGE_OPTIONS, type Report, type TimeRange } from '@/types/intelligence';
import { PopulationChart } from './PopulationChart';
import { Network, PlayTimes } from './PlayTimes';

const ranges = { '6h': '6 hours', '1d': '24 hours', '7d': '7 days', '30d': '30 days', '90d': '90 days', '6m': '6 months', '1y': 'year' };
const date = (ts: number) => new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
const stamp = (ts: number) => new Date(ts).toLocaleString(undefined, {
  month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
});

function Dashboard({ report, now, choose }: { report: Report; now: number; choose: (id: string) => void }) {
  const { analytics: a, activity, generatedAt } = report;
  const { latest, joins, leaves, intervals } = activity;
  const { outlook, trend, gap } = a;
  const age = latest ? Math.max(0, Math.floor((now - latest.ts) / 60_000)) : 0;
  const stale = latest && !isFresh(latest, now);
  const current = latest?.status === 'online' && !stale;
  const comparison = outlook.normal && { busy: 'Busier than usual', normal: 'About normal', quiet: 'Quieter than usual' }[outlook.normal];
  const observed = a.avgPlayers !== null;
  const hasNetwork = report.compareRows.some(row => row.latest || row.avgPlayers !== null);
  return (
    <>
      <div className="si-card">
        <div className="si-row">
          <h3>{current ? comparison ?? 'Population' : !latest || stale ? 'No recent count' : latest.status === 'offline' ? 'Offline' : 'Restarting'}</h3>
          {latest && <small className="si-source" title={stamp(latest.ts)}>
            <Radio size={15} aria-hidden className={current ? 'si-accent' : ''} />
            {latest.source === 'adm' ? 'Server log' : 'Server query'} · {age < 1 ? 'Just now' : age < 60 ? age + ' min ago' : stamp(latest.ts)}
          </small>}
        </div>
        {gap && <p>Readings stopped from {date(gap.before)} to {date(gap.after)}.{outlook.basis === 'older' && ' Estimates use older counts.'}</p>}
        {(observed || current) && <dl className="si-stats">
          <div><dt>Online now</dt><dd className={current ? 'si-accent' : ''}>{current ? latest.players : '–'}
            {current && latest.capacity > 0 && <small> / {latest.capacity}</small>}</dd>
            {current && outlook.usual !== null && <small>{averageLabel(outlook.usual)} {outlook.basis === 'older' ? 'before the gap' : 'usually'}</small>}</div>
          <div><dt>Average</dt><dd>{averageLabel(a.avgPlayers)}</dd><small>Last {ranges[a.timeRange]}</small></div>
          <div><dt>High</dt><dd>{a.peakPlayers === null ? '–' : +a.peakPlayers.toFixed(1)}</dd>
            {a.peakAt !== null && a.peakPlayers !== 0 && <small>{stamp(a.peakAt)}</small>}</div>
        </dl>}
        {observed ? <>
          <PopulationChart analytics={a} end={generatedAt} />
          <div className="si-row si-caption">
            <small>Your time · {a.peakPlayers ? 'Dashed line shows the average' : 'Empty at every check'}</small>
            <small>{a.hoursSeen.toLocaleString()} of {a.hoursTotal.toLocaleString()} hours sampled</small>
          </div>
          {a.partialPeaks && <small>Some older hours only saved an average, so we may have missed a peak.</small>}
        </> : <p className="si-empty">No player counts in the last {ranges[a.timeRange]}. Try another period or server.</p>}
        {(observed || joins !== null) && <div className="si-row si-flow">
          {observed && <span>{trend ? <>
            <strong>{trend.direction === 'stable' ? 'Steady' : trend.direction === 'up' ? 'Up' : 'Down'} this week</strong>
            {' · '}{averageLabel(trend.previous)} to {averageLabel(trend.current)} players across {trend.pairs} matching hours.
          </> : 'Need two weeks of readings to show a trend.'}</span>}
          {joins !== null && now - generatedAt < 5 * 60_000 && <span>Last hour · {joins} joined, {leaves} left
            {intervals > 0 && <> · {intervals} of 12 checks</>}</span>}
        </div>}
      </div>
      {hasNetwork && <div className={current || a.patterns.length ? 'si-lower si-split' : 'si-lower'}>
        {(current || a.patterns.length > 0) && <PlayTimes data={a} now={now} current={current} />}
        <Network report={report} now={now} choose={choose} period={ranges[a.timeRange]} />
      </div>}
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
          setNow(Date.now());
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
        <div role="group" className="tabs" aria-label="Time range">{TIME_RANGE_OPTIONS.map(item =>
          <button type="button" key={item.value} aria-pressed={range === item.value}
            onClick={() => setRange(item.value)}>{item.label}</button>)}</div>
      </div>
      {failed && <p role="alert">Couldn’t refresh server history. <button onClick={() => { setRetry(n => n + 1); setFailed(false); }}>Try again</button></p>}
      {selected ? <Dashboard key={server + range} report={selected} now={now} choose={id => {
        setServer(id);
        const panel = document.getElementById('server-intelligence');
        panel?.querySelector('select')?.focus({ preventScroll: true });
        panel?.scrollIntoView({ block: 'start' });
      }} /> : !failed && <p role="status" className="si-empty">Loading player counts…</p>}
    </section>
  );
}
