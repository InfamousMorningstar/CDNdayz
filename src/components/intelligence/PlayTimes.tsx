"use client";

import { useMemo, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { averageLabel, bestTime, isFresh, localWeek, tonight } from '@/lib/population-local';
import { servers } from '@/lib/servers';
import type { ForecastPoint, Report, ServerAnalytics } from '@/types/intelligence';

const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const clock = (ts: number, zone = false) => new Date(ts).toLocaleTimeString(undefined, {
  hour: 'numeric', minute: new Date(ts).getMinutes() ? '2-digit' : undefined,
  timeZoneName: zone ? 'short' : undefined,
});
const range = (p: ForecastPoint) => p.low + '–' + p.high;

function Week({ data }: { data: ServerAnalytics }) {
  const cells = useMemo(() => localWeek(data.patterns), [data.patterns]);
  const [active, setActive] = useState(12);
  const [hover, setHover] = useState<number | null>(null);
  const values = cells.filter(n => n !== null);
  if (values.length < 42) return null;
  const maximum = Math.max(1, ...values);
  function describe(i: number) {
    const start = (i % 12) * 2;
    const value = cells[i];
    return weekdays[Math.floor(i / 12)] + ' ' + start + ':00–' + (start + 2) + ':00 · ' +
      (value === null ? 'Too few readings' : averageLabel(value) + ' players on average');
  }
  return (
    <div className="si-week">
      <h4>{data.outlook.basis === 'older' ? 'Before the gap' : 'Usual week'}</h4>
      <div className="si-grid" role="group" aria-label="Average players in your time zone. Use the arrow keys to explore."
        onPointerLeave={() => setHover(null)}>
        <span />
        {Array.from({ length: 12 }, (_, i) => <small key={i}>{String(i * 2).padStart(2, '0')}</small>)}
        {[1, 2, 3, 4, 5, 6, 0].map(day =>
          <div key={day} className="si-day">
            <small>{weekdays[day]}</small>
            {Array.from({ length: 12 }, (_, h) => {
              const i = day * 12 + h;
              const avg = cells[i];
              const amount = avg === null ? 0 : Math.round(12 + 88 * avg / maximum);
              return <button key={i} type="button" aria-label={describe(i)} tabIndex={i === active ? 0 : -1}
                data-cell={i} onPointerEnter={() => setHover(i)} onClick={() => setActive(i)}
                onFocus={() => { setActive(i); setHover(null); }}
                onKeyDown={e => {
                  const step = { ArrowLeft: -1, ArrowRight: 1, ArrowDown: 12, ArrowUp: -12 }[e.key];
                  if (!step) return;
                  e.preventDefault();
                  const next = (i + step + 84) % 84;
                  e.currentTarget.closest('.si-grid')?.querySelector<HTMLButtonElement>('[data-cell="' + next + '"]')?.focus();
                }}
                style={{ background: 'color-mix(in srgb, var(--v2-online) ' + amount + '%, var(--v2-subtle))' }} />;
            })}
          </div>)}
      </div>
      <small>{describe(hover ?? active)}</small>
    </div>
  );
}

export function PlayTimes({ data, now, current }: { data: ServerAnalytics; now: number; current: boolean }) {
  const { outlook } = data;
  const best = current && bestTime(outlook.points, now);
  const next = current ? outlook.points.filter(p => p.timestamp > now && p.timestamp <= now + 6 * 3600000) : [];
  const shifts = next.some(p => new Date(p.timestamp).getTimezoneOffset() !== new Date(now).getTimezoneOffset());
  return (
    <section className="si-patterns">
      <h3>When to play</h3>
      {best ? <p>Try <strong>{weekdays[new Date(best.timestamp).getDay()]} at {clock(best.timestamp, shifts)}</strong>
        {' '}for about {best.players} {best.players === 1 ? 'player' : 'players'} (range {range(best)}).</p>
        : <p>{!current ? 'Waiting for a fresh count.' : !next.length ? 'Too few days to pick a time yet.'
          : 'No clear busy hour in the next day.'}</p>}
      {next.length > 0 && <>
        <div className="si-outlook">{next.map(p =>
          <div key={p.timestamp}><small>{clock(p.timestamp, shifts)}</small><strong>{p.players}</strong><small>{range(p)}</small></div>
        )}</div>
        <small>Expected players and range · Your time</small>
      </>}
      <Week data={data} />
    </section>
  );
}

export function Network({ report, now, choose, period }: {
  report: Report; now: number; choose: (id: string) => void; period: string;
}) {
  const [history, setHistory] = useState(false);
  const rows = report.compareRows.map(row => {
    const fresh = row.latest && isFresh(row.latest, now);
    const online = fresh && row.latest?.status === 'online';
    const pick = online ? tonight(row.forecast, now) : null;
    return { ...row, count: online ? row.latest!.players : null, pick,
      name: servers.find(server => server.id === row.serverId)?.name };
  });
  const score = (row: typeof rows[number]) => (history ? row.avgPlayers : row.pick?.estimate) ?? -1;
  rows.sort((a, b) => score(b) - score(a) || (b.count ?? -1) - (a.count ?? -1));
  const hasPicks = rows.some(row => row.pick);
  return (
    <section className="si-compare">
      <div className="si-row">
        <h3>{history ? 'All servers' : 'Tonight'}</h3>
        <button type="button" className="si-switch" onClick={() => setHistory(!history)}>
          {history ? 'See tonight' : 'See history'}
        </button>
      </div>
      <p>{history ? 'Last ' + period + '. Pick a server to see its chart.' :
        hasPicks ? 'Busiest first. Best hour from 6 PM to midnight, your time.' :
        new Date(now).getHours() >= 23 ? 'No full hours left tonight. Check who’s on now.' : 'No estimates yet. Check who’s on now.'}</p>
      <div className="si-line"><span>Server</span><span>Now</span><span>{history ? 'Avg' : 'Time'}</span><span>{history ? 'High' : 'Range'}</span></div>
      {rows.map(row =>
        <button type="button" className="si-line" key={row.serverId} aria-pressed={row.serverId === report.analytics.serverId}
          onClick={() => choose(row.serverId)}>
          <span>{row.name} <ArrowUpRight size={13} aria-hidden /></span>
          <span>{row.count ?? '–'}</span>
          <span>{history ? averageLabel(row.avgPlayers) : row.pick && row.pick.players > 0 ? clock(row.pick.timestamp) : '–'}</span>
          <span>{history ? row.peakPlayers == null ? '–' : +row.peakPlayers.toFixed(1) :
            row.pick ? range(row.pick) + (row.basis === 'older' ? '*' : '') : '–'}</span>
        </button>)}
      {!history && hasPicks && <small>{rows.some(row => row.pick && row.basis === 'older') && '* Uses older counts. '}
        A blank means no clear time or too few readings.</small>}
    </section>
  );
}
