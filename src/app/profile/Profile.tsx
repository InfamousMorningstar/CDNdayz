'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, LoaderCircle } from 'lucide-react';
import type { Land } from './hills';
import { Terrain } from './Terrain';
import { Beta } from './Beta';
import { Rewind } from './Rewind';
import { Settings } from './Settings';
import type { Profile as Player, Season } from './words';

// Every season gets its own light.
const looks: Record<string, Pick<Land, 'line' | 'glow' | 'ground' | 'snow'>> = {
  winter: { line: '#8fbad0', glow: '#ffb765', ground: '#152836', snow: true },
  spring: { line: '#8fca95', glow: '#ffdc7a', ground: '#132b22', snow: false },
  summer: { line: '#e0b169', glow: '#ff8552', ground: '#33230f', snow: false },
  autumn: { line: '#d98e63', glow: '#ffcb66', ground: '#321a12', snow: false },
};

function thisSeason() {
  return ['winter', 'spring', 'summer', 'autumn'][Math.floor(new Date().getUTCMonth() / 3)];
}

// Nobody signed in, so make up some hills to look at.
const sample = Array.from({ length: 26 }, (_, i) => ({ at: i * 1.9 * 86400000, hours: 1.4 + 3.4 * Math.abs(Math.sin(i * 1.7)) }));

const notes: Record<string, string> = {
  cancelled: 'You backed out of the Steam sign-in. No harm done.',
  failed: "Steam sign-in didn't go through. Give it another go.",
};

type State = 'loading' | 'out' | 'down' | 'busy' | 'in';

async function get<T>(path: string): Promise<{ status: number; data?: T }> {
  try {
    const res = await fetch(path, { cache: 'no-store' });
    return { status: res.status, data: res.ok ? await res.json() : undefined };
  } catch {
    return { status: 0 };
  }
}

export function Profile() {
  const [state, setState] = useState<State>('loading');
  const [season, setSeason] = useState<Season | null>(null);
  const [player, setPlayer] = useState<Player | null>(null);
  const [note, setNote] = useState('');

  const load = useCallback(async (id?: string) => {
    const [replay, stats] = await Promise.all([
      get<Season>('/api/steam/season' + (id ? '?season=' + id : '')),
      get<Player>('/api/steam/profile'),
    ]);
    if (replay.status === 401) return setState('out');
    if (!replay.data) return setState(replay.status === 429 ? 'busy' : 'down');
    setSeason(replay.data);
    // The scoreboard numbers are a bonus. The replay works without them.
    setPlayer(old => stats.data ?? old);
    setState('in');
  }, []);

  useEffect(() => {
    const result = new URLSearchParams(location.search).get('signin');
    if (result) history.replaceState(history.state, '', '/profile');
    const start = async () => {
      await load();
      setNote(notes[result ?? ''] ?? '');
    };
    start();
  }, [load]);

  const land = useMemo<Land>(() => {
    if (!season) return { ...looks[thisSeason()], start: 0, hills: sample, pins: [] };
    return {
      ...looks[season.season.split('-')[1]], start: season.start,
      hills: season.calendar.map(d => ({ at: Date.parse(d.day), hours: d.seconds / 3600 })),
      pins: [
        ...season.calendar.flatMap(d => Array.from({ length: Math.min(d.deaths, 4) }, (_, i) => (
          { at: Date.parse(d.day) + (i + 1) * 17280000, death: true }))),
        ...season.moments.map(m => ({ at: m.at, death: false })),
      ],
    };
  }, [season]);
  const look = { '--line': land.line, '--glow': land.glow, '--ground': land.ground } as React.CSSProperties;

  function erased() {
    window.scrollTo({ top: 0 });
    load(season?.season);
  }

  if (state === 'in' && season) {
    return (
      <div style={look} key={season.season}>
        <div className="trail">
          <Terrain land={land} />
          <Rewind season={season} name={player?.name ?? null} pick={id => { window.scrollTo({ top: 0 }); load(id); }} />
        </div>
        <Settings season={season} player={player} setPlayer={setPlayer} erased={erased}
          signedOut={() => { setSeason(null); setPlayer(null); setState('out'); window.scrollTo({ top: 0 }); }} />
      </div>
    );
  }

  return (
    <div style={look}>
      <div className="trail">
        <Terrain land={land} />
        <section className="trail-start">
          {state === 'loading' ? (
            <p className="trail-wait" role="status"><LoaderCircle size={22} aria-hidden="true" /> Checking if you&apos;re signed in</p>
          ) : (
            <>
              <h1>Your season, mapped</h1>
              {state === 'out' ? (
                <>
                  <p className="trail-lead">Every day you play raises a hill. Every death leaves a mark. Sign in and walk back through it: how you died, what you shot, and what kind of survivor you turned out to be.</p>
                  <Beta />
                  <a className="trail-button" href="/api/steam/login">Sign in with Steam <ArrowUpRight size={20} aria-hidden="true" /></a>
                  {note && <p className="trail-note" role="status">{note}</p>}
                </>
              ) : (
                <>
                  <p className="trail-lead" role="alert">{state === 'busy'
                    ? 'Too many tries in a row. Wait a minute, then go again.'
                    : "Seasons aren't loading right now. That's on our end."}</p>
                  <button className="trail-button" onClick={() => { setState('loading'); load(); }}>Try again</button>
                </>
              )}
            </>
          )}
        </section>
      </div>
      {state === 'out' && (
        <section className="trail-promise" aria-labelledby="promise">
          <h2 id="promise">What signing in does</h2>
          <dl>
            <div><dt>Steam asks for your password, we don&apos;t</dt><dd>You sign in on Steam&apos;s own site. All it tells us is which account is yours.</dd></div>
            <div><dt>Your Steam ID isn&apos;t kept</dt><dd>We turn it into the same code your game already uses in our server logs, then drop it.</dd></div>
            <div><dt>Your season stays yours</dt><dd>Only you can open it. We never sell your data, and you can erase it whenever you want.</dd></div>
          </dl>
          <a href="/legal/privacy#seasons">Read the full privacy policy</a>
        </section>
      )}
    </div>
  );
}
