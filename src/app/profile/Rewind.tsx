'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Download, Pause, Play, RotateCcw } from 'lucide-react';
import { Beta } from './Beta';
import { saveCard } from './card';
import {
  axes, causes, clock, day, deathLine, hits, killsHidden, localHours, momentLine, oclock, seasonName, serverName, some,
  sortedCounts, span, styles, type Season,
} from './words';

function Part({ id, big, small, children }: { id: string; big: ReactNode; small?: string; children: ReactNode }) {
  return (
    <section className="part" aria-labelledby={id}>
      <h2 id={id}><span>{big}</span>{small && <small> {small}</small>}</h2>
      {children}
    </section>
  );
}

/** Five to a bundle, like you'd scratch into a wall. */
function Tally({ count }: { count: number }) {
  const shown = Math.min(count, 60);
  return (
    <span className="tally" aria-hidden="true">
      {Array.from({ length: Math.ceil(shown / 5) }, (_, i) => {
        const marks = Math.min(5, shown - i * 5);
        return (
          <svg key={i} viewBox="0 0 34 26" width="34" height="26">
            {Array.from({ length: Math.min(4, marks) }, (_, m) => <path key={m} d={`M${6 + m * 7} ${3 + (m * 5 + i) % 3}l${(m + i) % 2 ? 1 : -1} 20`} />)}
            {marks === 5 && <path d="M1 19L32 6" />}
          </svg>
        );
      })}
    </span>
  );
}

function Dial({ hours }: { hours: number[] }) {
  const most = Math.max(...hours);
  const top = hours.indexOf(most);
  return (
    <figure className="dial">
      <svg viewBox="-110 -110 220 220" role="img" aria-label={`Your busiest hour starts at ${oclock(top)}.`}>
        <circle r="46" />
        {hours.map((n, h) => (
          <line key={h} className={h === top ? 'top' : undefined} transform={`rotate(${h * 15 + 7.5})`} y1="-52" y2={-54 - 44 * n / most} />
        ))}
        <text y="-31">12 am</text><text x="29" y="4">6</text><text y="39">12 pm</text><text x="-29" y="4">6</text>
      </svg>
      <figcaption>You&apos;re mostly on around <strong>{oclock(top)}</strong>.</figcaption>
    </figure>
  );
}

function Bar({ value }: { value: number }) {
  return <i className="bar" aria-hidden="true"><b style={{ transform: `scaleX(${value / 100})` }} /></i>;
}

export function Rewind({ season, name, pick }: { season: Season; name: string | null; pick: (id: string) => void }) {
  const root = useRef<HTMLDivElement>(null);
  const [playing, setPlaying] = useState(false);
  const [over, setOver] = useState(false);

  useEffect(() => {
    const seen = new IntersectionObserver(entries => {
      for (const entry of entries) if (entry.isIntersecting) entry.target.setAttribute('data-seen', '');
    }, { threshold: .25, rootMargin: '0px 0px -12% 0px' });
    root.current!.querySelectorAll('.part').forEach(part => seen.observe(part));
    return () => seen.disconnect();
  }, []);

  // Rolls through the season by itself. Touch anything and you've got the wheel back.
  // How far there is to go before the season runs out.
  const left = () => root.current!.closest('.trail')!.getBoundingClientRect().bottom - window.innerHeight;

  useEffect(() => {
    const check = () => setOver(left() < 8);
    window.addEventListener('scroll', check, { passive: true });
    return () => window.removeEventListener('scroll', check);
  }, []);

  function play() {
    if (!playing && left() < 8) {
      root.current!.querySelectorAll('.part').forEach(part => part.removeAttribute('data-seen'));
      window.scrollTo({ top: 0, behavior: 'instant' });
      setOver(false);
    }
    setPlaying(!playing);
  }

  useEffect(() => {
    if (!playing) return;
    let raf = 0, last = performance.now(), spot = window.scrollY, speed = 0;
    const stop = (event: Event) => {
      if (!(event.target as Element).closest?.('.trail-play')) setPlaying(false);
    };
    function roll(now: number) {
      const gap = Math.min(50, now - last);
      last = now;
      speed += (window.innerHeight / 5200 - speed) * .03;
      spot += speed * gap;
      const end = left() + window.scrollY;
      window.scrollTo({ top: Math.min(spot, end), behavior: 'instant' });
      if (spot < end) raf = requestAnimationFrame(roll);
      else setPlaying(false);
    }
    raf = requestAnimationFrame(roll);
    const events = ['wheel', 'touchstart', 'keydown', 'pointerdown'];
    events.forEach(e => window.addEventListener(e, stop, { passive: true }));
    return () => {
      cancelAnimationFrame(raf);
      events.forEach(e => window.removeEventListener(e, stop));
    };
  }, [playing]);

  const t = season.totals;
  const style = styles[season.style.style ?? ''];
  const title = seasonName(season.season);
  const [played, unit] = clock(t.seconds ?? 0);
  const deaths = sortedCounts(season.causes);
  const taken = hits(season.taken), dealt = hits(season.dealt);
  const shot = season.longestShot;
  const guns = season.weapons.slice(0, 5);
  const hidden = season.servers.filter(killsHidden).map(s => serverName(s.serverId));
  const made = [...sortedCounts(season.placed ?? {}), ...sortedCounts(season.built ?? {})]
    .filter(([item]) => item !== 'other').sort((a, b) => b[1] - a[1]).slice(0, 6);
  const change = season.change;
  const changes = change ? ([
    ['Hours', change.seconds === null ? null : Math.round(change.seconds / 3600)], ['Kills', change.kills],
    ['Deaths', change.deaths], ['Days played', change.days],
  ] as [string, number | null][]).filter(row => row[1] !== null) : [];

  const seasons = season.seasons.length > 1 && (
    <div className="trail-seasons" role="group" aria-label="Season">
      {season.seasons.map(id => (
        <button key={id} aria-current={id === season.season || undefined} onClick={() => id !== season.season && pick(id)}>{seasonName(id)}</button>
      ))}
    </div>
  );

  if (season.empty) {
    return (
      <div ref={root} className="trail-start">
        <h1>{name ?? 'Your season'}</h1>
        <p className="trail-lead">Nothing on the map for {title} yet. Play a session on any CDN server and your first hill shows up within the hour.</p>
        <Beta />
        {seasons}
      </div>
    );
  }

  return (
    <div ref={root}>
      <section className="trail-start">
        <h1>{name ?? 'Your season'}</h1>
        <p className="trail-season">{title}{season.inProgress && ', so far'}</p>
        <p className="trail-lead">Each hill is a day you played. The red lights are where you died.</p>
        <Beta />
        {seasons}
      </section>

      {t.seconds !== null && (
        <Part id="time" big={played} small={unit}>
          <p>
            That&apos;s {some(t.sessions, 'session')} over {some(t.days, 'day')}
            {season.mostPlayed && <>, mostly on <strong>{serverName(season.mostPlayed.serverId)}</strong></>}.
            {season.streak.longest > 2 && ` Your best run was ${season.streak.longest} days in a row.`}
            {season.longestSession && ` The longest sitting went ${span(season.longestSession.seconds)}.`}
          </p>
          {hidden.length > 0 && <p className="aside">AI kills on {new Intl.ListFormat('en').format(hidden)} don&apos;t show up yet. The server logs leave them out.</p>}
          {season.hoursUtc && Math.max(...season.hoursUtc) > 0 && <Dial hours={localHours(season.hoursUtc)} />}
        </Part>
      )}

      <Part id="style" big={style ? style[0] : 'Not enough yet'}>
        <p className="quip">{style ? style[1] : 'Give us a few more runs to go on.'}</p>
        {axes.some(([key]) => season.style.axes[key as keyof typeof season.style.axes] !== null) && (
          <ul className="axes">
            {axes.map(([key, label]) => {
              const value = season.style.axes[key as keyof typeof season.style.axes];
              return value !== null && <li key={key}><span>{label}</span><b>{value}%</b><Bar value={value} /></li>;
            })}
          </ul>
        )}
      </Part>

      <Part id="deaths" big={t.deaths.toLocaleString()} small={t.deaths === 1 ? 'death' : 'deaths'}>
        {t.deaths === 0 ? <p>Not one. Either you&apos;re very good or very careful.</p> : (
          <ol className="deaths">
            {deaths.map(([cause, count]) => (
              <li key={cause}>
                <strong>{causes[cause] ?? cause}</strong><span className="sr-only">, {count}</span><Tally count={count} />
                {season.examples[cause] && !['unknown', 'respawn', 'suicide'].includes(cause) && <p>{deathLine(season.examples[cause])}</p>}
              </li>
            ))}
          </ol>
        )}
        <dl className="pairs">
          {season.longestLife && <div><dt>Longest life</dt><dd>{span(season.longestLife.seconds)}</dd></div>}
          {season.shortestLife && <div><dt>Shortest life</dt><dd>{span(season.shortestLife.seconds)}</dd></div>}
          {t.knockouts > 0 && <div><dt>Knocked out</dt><dd>{some(t.knockouts, 'time')}</dd></div>}
          {t.recoveries > 0 && <div><dt>Got back up</dt><dd>{some(t.recoveries, 'time')}</dd></div>}
        </dl>
      </Part>

      {t.kills > 0 && (
        <Part id="kills" big={t.kills.toLocaleString()} small={t.kills === 1 ? 'kill' : 'kills'}>
          <p>{some(t.playerKills, 'player')} and {t.aiKills.toLocaleString()} AI. {t.headshotRate !== null && t.headshots > 0 && `${Math.round(t.headshotRate)}% were headshots.`}</p>
          <ol className="guns">
            {guns.map(gun => (
              <li key={gun.weapon}>
                <span>{gun.weapon === 'other' ? 'Everything else' : gun.weapon}</span><b>{gun.kills}</b>
                <Bar value={100 * gun.kills / guns[0].kills} />
                {gun.longest !== null && gun.longest > 0 && <small>Longest {Math.round(gun.longest)} m</small>}
              </li>
            ))}
          </ol>
        </Part>
      )}

      {shot && shot.distance >= 50 && (
        <Part id="shot" big={Math.round(shot.distance) + ' m'}>
          <p>Your longest shot. {shot.weapon === 'other' ? '' : `${shot.weapon}, `}{shot.target === 'ai' ? 'one very surprised AI' : 'one very surprised player'}{shot.headshot && ', straight to the head'}. {day(shot.at)}.</p>
          <div className="range" aria-hidden="true">
            <i /><span>You</span><span>Them</span>
          </div>
          <p className="aside">About {Math.max(1, Math.round(shot.distance / 105))} football {Math.round(shot.distance / 105) > 1 ? 'pitches' : 'pitch'} end to end.</p>
        </Part>
      )}

      {taken && dealt && (
        <Part id="body" big="Where it hurt">
          <p>Damage you took, next to damage you handed out.</p>
          <table className="body-hits">
            <thead><tr><th scope="col">You took</th><td /><th scope="col">You dealt</th></tr></thead>
            <tbody>{taken.map((row, i) => (
              <tr key={row.name}><td>{row.share}%<Bar value={row.share} /></td><th scope="row">{row.name}</th><td>{dealt[i].share}%<Bar value={dealt[i].share} /></td></tr>
            ))}</tbody>
          </table>
        </Part>
      )}

      {season.moments.length > 1 && (
        <Part id="moments" big="The ones to remember">
          <ol className="moments">
            {season.moments.map(m => {
              const [what, more] = momentLine(m);
              return <li key={m.type}><time dateTime={new Date(m.at).toISOString()}>{day(m.at)}</time><strong>{what}</strong><p>{more}</p></li>;
            })}
          </ol>
        </Part>
      )}

      {(season.servers.length > 1 || made.length > 0) && (
        <Part id="places" big={some(season.servers.length, 'server')}>
          <ul className="guns">
            {season.servers.map(s => (
              <li key={s.serverId}>
                <span>{serverName(s.serverId)}</span><b>{s.seconds === null ? 'Time unknown' : span(s.seconds)}</b>
                <Bar value={100 * (s.seconds ?? 0) / Math.max(1, season.servers[0].seconds ?? 1)} />
                <small>{killsHidden(s) && !s.kills ? 'AI kills not logged' : some(s.kills, 'kill')}, {some(s.deaths, 'death')}</small>
              </li>
            ))}
          </ul>
          {made.length > 0 && <p className="aside">You also put down {made.map(([item, n]) => `${n} × ${item}`).join(', ')}.</p>}
        </Part>
      )}

      {(season.percentiles || changes.length > 0) && (
        <Part id="others" big={season.percentiles ? `Ahead of ${season.percentiles.kills}%` : 'Since last season'}>
          {season.percentiles && <p>You have more kills than {season.percentiles.kills}% of CDN regulars this season, and more hours than {season.percentiles.seconds}% of them.</p>}
          {changes.length > 0 && (
            <>
              {season.percentiles && <p className="aside">Next to {seasonName(change!.season)}:</p>}
              <dl className="pairs">
                {changes.map(([label, n]) => <div key={label}><dt>{label}</dt><dd>{n! > 0 ? '+' : ''}{n!.toLocaleString()}</dd></div>)}
              </dl>
            </>
          )}
        </Part>
      )}

      <Part id="keep" big={season.inProgress ? "It's not over yet" : "That's a wrap"}>
        <p>{season.inProgress ? `${title} ends ${day(season.end - 1)}. Come back and see how far you got.` : `That was ${title}.`}</p>
        <button className="trail-button" onClick={event => saveCard(season, name, event.currentTarget)}><Download size={19} aria-hidden="true" /> Save as a picture</button>
      </Part>

      <button className="trail-play" onClick={play}>
        {playing ? <Pause size={18} aria-hidden="true" /> : over ? <RotateCcw size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}
        <span>{playing ? 'Pause' : over ? 'Play again' : 'Play my season'}</span>
      </button>
    </div>
  );
}
