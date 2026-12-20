"use client";

import { useEffect, useRef, useState } from 'react';
import { Check, Copy, Search, Star, X } from 'lucide-react';
import { usePolling } from '@/hooks/usePolling';
import { getLauncherUrl, playStyle, getGameAddress, servers, type ServerStatus } from '@/lib/servers';

const mapNames = [...new Set(servers.map((server) => server.map))].sort();
function climate(map: string) {
  if (map === 'Namalsk' || map === 'Sakhal') return 'Cold';
  return map === 'Nasdara' ? 'Desert' : 'Temperate';
}

const favoriteKey = 'cdn:favourite-servers';
const statusLabels = {
  online: 'Online',
  restarting: 'Restarting',
  offline: 'Offline',
  unknown: 'Unverified',
};

export function ServerList({ preview = false }: { preview?: boolean }) {
  const [live, setLive] = useState<Record<string, ServerStatus>>({});
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const [requestState, setRequestState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);
  const [query, setQuery] = useState('');
  const [style, setStyle] = useState('');
  const [terrain, setTerrain] = useState('');
  const [preference, setPreference] = useState('PvE');
  const [weather, setWeather] = useState('');
  const [building, setBuilding] = useState('');
  const helper = useRef<HTMLDetailsElement>(null);
  const [map, setMap] = useState('');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copyFailedId, setCopyFailedId] = useState<string | null>(null);
  // Stays up longer than "Copied" so you have time to switch to the launcher.
  const [joinHelp, setJoinHelp] = useState<{ id: string; open: boolean } | null>(null);
  const [announcement, setAnnouncement] = useState({ message: '', revision: 0 });
  const requestInProgress = useRef(false);
  const initialMapApplied = useRef(false);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    if (preview || initialMapApplied.current) return;
    initialMapApplied.current = true;
    const requested = new URLSearchParams(window.location.search).get('map');
    // eslint-disable-next-line react-hooks/set-state-in-effect -- browser-only value, read after hydration
    if (requested && mapNames.includes(requested)) setMap(requested);
  }, [preview]);

  useEffect(() => {
    try {
      const value: unknown = JSON.parse(localStorage.getItem(favoriteKey) ?? '[]');
      if (Array.isArray(value)) {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- browser-only value, read after hydration
        setFavoriteIds(value.filter((id): id is string => typeof id === 'string'));
      }
    } catch {
      // Storage is blocked. Favorites still work until you leave.
    }
    return () => clearTimeout(copyTimer.current);
  }, []);

  usePolling(async () => {
    if (requestInProgress.current) return;
    requestInProgress.current = true;
    try {
      const response = await fetch('/api/servers');
      if (!response.ok) throw new Error('Server status unavailable');
      const result: ServerStatus[] = await response.json();
      setLive(Object.fromEntries(result.map((server) => [server.id, server])));
      const timestamp = Number(response.headers.get('x-server-fetched-at'));
      setUpdatedAt(timestamp > 0 && Number.isFinite(timestamp) ? timestamp : Date.now());
      setRequestState('ready');
    } catch {
      setRequestState('error');
    } finally {
      requestInProgress.current = false;
    }
  }, 30_000);

  function toggleFavorite(id: string) {
    const next = favoriteIds.includes(id) ? favoriteIds.filter((favorite) => favorite !== id) : [...favoriteIds, id];
    setFavoriteIds(next);
    try {
      localStorage.setItem(favoriteKey, JSON.stringify(next));
    } catch {
      // Same here, they just won't be saved.
    }
  }

  async function copyAddress(id: string, name: string, address: string) {
    function announce(message: string) {
      setAnnouncement((previous) => ({ message, revision: previous.revision + 1 }));
    }

    setJoinHelp({ id, open: true });
    try {
      await navigator.clipboard.writeText(address);
      clearTimeout(copyTimer.current);
      setCopyFailedId(null);
      setCopiedId(id);
      announce(name + ' address copied. Joining steps are shown below the server.');
      copyTimer.current = setTimeout(() => setCopiedId(null), 2600);
    } catch {
      setCopiedId(null);
      setCopyFailedId(id);
      announce('Clipboard access failed. Select and copy ' + address + ' from the list.');
    }
  }

  const favoriteSet = new Set(favoriteIds);
  const search = query.trim().toLowerCase();
  const entries = servers.map((server) => ({
    ...server,
    address: getGameAddress(server),
    status: live[server.id]?.status ?? 'unknown' as const,
    live: live[server.id],
  }));
  const matching = entries.filter((server) =>
    (!map || server.map === map) &&
    (!style || (style === 'Beginner' ? server.id === 'chernarus-noob' : playStyle(server) === style)) &&
    (!terrain || climate(server.map) === terrain) &&
    (!favoritesOnly || favoriteSet.has(server.id)) &&
    (!search || [server.name, server.live?.name, server.map, playStyle(server), server.buildingSystem, server.address].some((value) => value?.toLowerCase().includes(search))),
  );
  const online = matching.filter((server) => server.status === 'online');
  const playerCount = online.reduce((total, server) => total + (server.live?.players ?? 0), 0);
  const sorted = matching.sort((a, b) =>
    Number(favoriteSet.has(b.id)) - Number(favoriteSet.has(a.id)) ||
    Number(b.status === 'online') - Number(a.status === 'online') ||
    (b.live?.players ?? 0) - (a.live?.players ?? 0),
  );
  const visible = preview ? sorted.slice(0, 3) : sorted;
  const suggestions = entries.filter(server =>
    preference === 'Beginner' ? server.id === 'chernarus-noob' : playStyle(server) === preference
  ).map(server => ({
    ...server,
    score: Number(Boolean(weather) && climate(server.map) === weather) +
      Number(Boolean(building) && server.buildingSystem === building),
  })).sort((a,b) => b.score - a.score || Number(b.status === 'online') - Number(a.status === 'online') ||
      (b.live?.players ?? 0) - (a.live?.players ?? 0));
  const pick = suggestions[0];

  return (
    <div className="v2-directory">
      {!preview && (
        <>
        <details className="finder-quiz" ref={helper}>
          <summary>Help me choose a server</summary>
          <div className="v2-directory-filters">
            <label>How do you play?
              <select value={preference} onChange={e => setPreference(e.target.value)}>
                <option value="PvE">Cooperate with players</option>
                <option value="PvP">Fight other players</option>
                <option value="Beginner">Learn the basics</option>
                <option value="Hardcore">Hardcore survival</option>
              </select>
            </label>
            <label>Preferred climate
              <select value={weather} onChange={e => setWeather(e.target.value)}>
                <option value="">Any climate</option><option>Cold</option><option>Desert</option><option>Temperate</option>
              </select>
            </label>
            <label>Building system
              <select value={building} onChange={e => setBuilding(e.target.value)}>
                <option value="">Any system</option><option value="vanilla">Vanilla</option><option value="expansion">Expansion</option><option value="bbp">BBP</option>
              </select>
            </label>
          </div>
          {pick && <div className="finder-pick" aria-live="polite">
            <div><strong>{pick.name}</strong> · {playStyle(pick)} · {climate(pick.map)} · {pick.buildingSystem || 'Building system unconfirmed'}
              {pick.score < Number(!!weather)+Number(!!building) && <p>Closest match for your play style. Some preferences differ or are unconfirmed.</p>}
            </div>
            <button className="v2-button v2-button-secondary" onClick={() => {
              setMap(''); setStyle(''); setTerrain(''); setFavoritesOnly(false); setQuery(pick.address);
              if (helper.current) helper.current.open = false;
              document.querySelector<HTMLInputElement>('.v2-search input')?.focus();
            }}>Show this server</button>
          </div>}
        </details>
        <p className="finder-tip">Open DZSA on a Windows PC or copy the address for Direct Connect.</p>
        <div className="v2-directory-filters">
          <label className="v2-search">
            <Search size={18} aria-hidden="true" />
            <span className="sr-only">Search servers</span>
            <input type="search" placeholder="Search servers, maps, or addresses" value={query} onChange={(event) => setQuery(event.target.value)} />
          </label>
          <select aria-label="Play style" value={style} onChange={e => setStyle(e.target.value)}>
            <option value="">All styles</option>
            <option>PvE</option><option>PvP</option><option>Hardcore</option><option value="Beginner">Beginner friendly</option>
          </select>
          <select aria-label="Climate" value={terrain} onChange={e => setTerrain(e.target.value)}>
            <option value="">All climates</option>
            <option>Cold</option><option>Desert</option><option>Temperate</option>
          </select>
          <select aria-label="Filter by map" value={map} onChange={(event) => setMap(event.target.value)}>
            <option value="">All maps</option>
            {mapNames.map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
          <button type="button" className="v2-button v2-button-secondary" aria-pressed={favoritesOnly} onClick={() => setFavoritesOnly(!favoritesOnly)}>
            <Star size={16} aria-hidden="true" /> Favorites
          </button>
        </div>
        </>
      )}
      <div className="v2-directory-summary">
        <span>{preview ? entries.length : visible.length} {visible.length === 1 ? 'server' : 'servers'}</span>
        {requestState === 'loading' && <span>Checking live status…</span>}
        {requestState === 'ready' && matching.length > 0 && <span>
          <i className="v2-status-dot" data-status={online.length ? 'online' : 'unknown'} />
          {matching.every(s => s.status === 'unknown') ? 'Population unverified' :
            <>{online.length} online · {playerCount} playing{matching.some(s => s.status === 'unknown') && ' · Partial data'}</>}
        </span>}
        {requestState === 'error' && <span>{updatedAt ? 'Showing last checked status' : 'Live status unavailable'}</span>}
      </div>
      {visible.length ? (
        <ul className="v2-server-list" aria-label="DayZ servers">
          {visible.map((server) => {
            const favorite = favoriteSet.has(server.id);
            const copied = copiedId === server.id;
            const liveStatus = server.live;
            const showPlayers = server.status === 'online' && liveStatus;
            return (
              <li key={server.id} className="v2-server-row">
                <div className="v2-server-identity">
                  <strong>{server.name}</strong>
                  <span className="server-tags">
                    <b className="server-tag" data-style={playStyle(server)}>{playStyle(server)}</b>
                    {server.id === 'chernarus-noob' && <b className="server-tag">Beginner friendly</b>}
                    {server.map}
                  </span>
                  {!preview && <span className="finder-system">{server.buildingSystem && (server.buildingSystem === 'bbp' ? 'BBP' : server.buildingSystem) + ' building · '}<a href={'/features?server='+server.id+'#mod-inventory'}>Mods</a></span>}
                </div>
                <span className="v2-status"><i className="v2-status-dot" data-status={server.status} />{statusLabels[server.status]}</span>
                <span className="v2-player-count">{showPlayers ? (
                  <><strong>{liveStatus.players}{liveStatus.maxPlayers > 0 ? ' / ' + liveStatus.maxPlayers : ''}</strong> players</>
                ) : '—'}</span>
                <div className="v2-server-connect">
                  <code>{server.address}</code>
                  <a href={getLauncherUrl(server)} className="v2-button v2-button-primary finder-join" aria-label={'Join ' + server.name + ' via DZSA'} target="_blank" rel="noopener noreferrer">DZSA ↗</a>
                  <button type="button" className="v2-button v2-button-secondary v2-copy" onClick={() => copyAddress(server.id, server.name, server.address)} aria-label={'Copy address for ' + server.name}>
                    {copied ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
                    <span>{copied ? 'Copied' : 'Copy'}</span>
                  </button>
                  {!preview && (
                    <button type="button" className="v2-icon-button v2-favorite" onClick={() => toggleFavorite(server.id)} aria-label={'Favorite ' + server.name} aria-pressed={favorite}>
                      <Star size={18} aria-hidden="true" fill={favorite ? 'currentColor' : 'none'} />
                    </button>
                  )}
                </div>
                {joinHelp?.id === server.id && (
                  <section className="join-help" hidden={!joinHelp.open} inert={!joinHelp.open} aria-label={'How to join ' + server.name}>
                    <div>
                      <strong>How to join</strong>
                      <button type="button" className="v2-icon-button" onClick={() => setJoinHelp({ id: server.id, open: false })} aria-label="Close joining steps"><X size={17} aria-hidden="true" /></button>
                    </div>
                    {copyFailedId === server.id && <p>Your browser blocked copying. Select <code>{server.address}</code> and copy it yourself.</p>}
                    <ol>
                      <li>On your gaming PC, open the <strong>DayZ Launcher</strong> and choose <strong>Direct Connect</strong>.</li>
                      <li>Paste <code>{server.address}</code>.</li>
                      <li>Let the launcher set up any <a href={'/features?server=' + server.id + '#mod-inventory'}>required mods</a>, then join.</li>
                    </ol>
                    <p>Use DZSA Launcher? Press the DZSA button instead. <a href="/dayz-error-codes">Can’t connect?</a></p>
                  </section>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="v2-list-note">
          <p>{favoritesOnly && !favoriteIds.length ? 'Star a server to save it here.' : 'No servers match these filters.'}</p>
          <button className="v2-text-link" type="button" onClick={() => { setQuery(''); setMap(''); setStyle(''); setTerrain(''); setFavoritesOnly(false); }}>Clear filters</button>
        </div>
      )}
      <p className="sr-only v2-directory-feedback" role="status">
        {announcement.message && <span key={announcement.revision}>{announcement.message}</span>}
      </p>
      {!preview && updatedAt && (
        <p className="v2-directory-updated">Last checked <time dateTime={new Date(updatedAt).toISOString()}>{new Date(updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time></p>
      )}
    </div>
  );
}
