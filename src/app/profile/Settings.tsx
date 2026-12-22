'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { seasonName, serverName, some, span, type Profile, type Season } from './words';

type Props = {
  season: Season; player: Profile | null; setPlayer: (p: Profile) => void; erased: () => void; signedOut: () => void;
};

const post = (path: string, body?: object) => fetch(path, {
  method: 'POST', headers: body && { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body),
}).catch(() => null);

export function Settings({ season, player, setPlayer, erased, signedOut }: Props) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [all, setAll] = useState(false);
  const ask = useRef<HTMLDialogElement>(null);
  const name = seasonName(season.season);

  async function run(job: () => Promise<Response | null>, done: () => void) {
    setBusy(true);
    setMessage('');
    const res = await job();
    setBusy(false);
    if (res?.ok) return done();
    setMessage(res?.status === 401 ? 'You got signed out. Reload the page and sign in again.'
      : res?.status === 429 ? 'Too many tries in a row. Wait a minute.' : "That didn't save. Try again in a minute.");
  }

  function hide() {
    const hidden = !player!.hidden;
    run(() => post('/api/steam/visibility', { hidden }), () => {
      setPlayer({ ...player!, hidden, rank: null });
      setMessage(hidden ? "You're off the scoreboard." : "You're back on the scoreboard.");
    });
  }

  function erase() {
    ask.current!.close();
    run(() => post('/api/steam/erase-season', all ? { all: true } : { season: season.season }), erased);
  }

  const t = player?.totals;
  return (
    <section className="trail-end" aria-labelledby="yours">
      {player && t && (t.playtime > 0 || t.kills > 0 || t.deaths > 0) && (
        <div className="trail-total">
          <h2>All time on the scoreboard</h2>
          <dl>
            <div><dt>Played</dt><dd>{span(t.playtime * 60)}</dd></div>
            <div><dt>Kills</dt><dd>{t.kills.toLocaleString()}</dd></div>
            <div><dt>Deaths</dt><dd>{t.deaths.toLocaleString()}</dd></div>
            <div><dt>Rank</dt><dd>{player.hidden ? 'Hidden' : player.rank ? `${player.rank.place} of ${player.rank.of}` : 'None yet'}</dd></div>
          </dl>
          {player.onlineServerId && <p>You&apos;re on {serverName(player.onlineServerId)} right now.</p>}
        </div>
      )}
      <div className="trail-controls">
        <h2 id="yours">Your data, your call</h2>
        {player && (
          <div>
            <p><strong>Public scoreboard</strong>{player.hidden ? 'Your name is hidden from everyone else.' : 'Your name and stats show up for everyone.'}</p>
            <button onClick={hide} disabled={busy}>{player.hidden ? 'Show me' : 'Hide me'}</button>
          </div>
        )}
        <div>
          <p><strong>Season replay</strong>Only you can see this. It deletes itself 13 months after the season ends.</p>
          <button onClick={() => { setAll(false); ask.current!.showModal(); }} disabled={busy}>Erase</button>
        </div>
        <div>
          <p><strong>This browser</strong>We keep you signed in for a week.</p>
          <button onClick={() => run(() => post('/api/steam/logout'), signedOut)} disabled={busy}>Sign out</button>
        </div>
        <p className="trail-message" role="status">{message}</p>
        <Link href="/legal/privacy#seasons">What we track and for how long</Link>
      </div>
      <dialog ref={ask} aria-labelledby="erase-title">
        <h2 id="erase-title">Erase {all ? 'every season' : name}?</h2>
        <p>This can&apos;t be undone.{(all || season.inProgress) && ' This season also stops counting for you until the next one starts.'} The public scoreboard isn&apos;t touched.</p>
        {season.seasons.length > 1 && (
          <label><input type="checkbox" checked={all} onChange={e => setAll(e.target.checked)} /> Erase all {some(season.seasons.length, 'season')}</label>
        )}
        <div>
          <button autoFocus onClick={() => ask.current!.close()}>Keep it</button>
          <button className="danger" onClick={erase}>Erase it</button>
        </div>
      </dialog>
    </section>
  );
}
