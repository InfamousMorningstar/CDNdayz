"use client";

import { useMemo, useRef, useState } from 'react';
import { ArrowUpRight, ChevronDown, ListChecks, Search, ShieldCheck, TriangleAlert } from 'lucide-react';
import { usePolling } from '@/hooks/usePolling';
import { servers } from '@/lib/servers';

interface ServerModRecord {
  id: string;
  serverName: string;
  map: string;
  endpoint: string;
  modCount: number | null;
  mods: Array<{
    name: string;
    steamWorkshopId?: string;
  }>;
  source: string;
  lastVerified: string;
  error?: string;
}

export function ServerModsOverview() {
  const [records, setRecords] = useState<ServerModRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [openRecordId, setOpenRecordId] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [serverFilter, setServerFilter] = useState<string>('all');

  const initialFilterApplied = useRef(false);

  const fetchMods = async () => {
    try {
      const response = await fetch('/api/server-mods');
      if (!response.ok) {
        throw new Error(`Failed to load server mods (${response.status})`);
      }

      const data = (await response.json()) as ServerModRecord[];
      if (!initialFilterApplied.current) {
        const id = new URLSearchParams(window.location.search).get('server');
        const server = data.find(item => item.id === id);
        if (server) {
          setServerFilter(server.serverName);
          setOpenRecordId(server.id);
        }
        initialFilterApplied.current = true;
      }
      setRecords(data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load server mods');
    } finally {
      setLoading(false);
    }
  };

  usePolling(fetchMods, 300_000);

  const verifiedCount = useMemo(
    () => records.filter((record) => record.modCount !== null).length,
    [records]
  );

  const totalModsAcrossServers = useMemo(
    () => records.reduce((sum, record) => sum + (record.modCount ?? 0), 0),
    [records]
  );

  const serverOptions = useMemo(
    () => Array.from(new Set(records.map((record) => record.serverName))).sort((a, b) => a.localeCompare(b)),
    [records]
  );

  const filteredRecords = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();

    return records.filter((record) => {
      const matchesServer = serverFilter === 'all' || record.serverName === serverFilter;
      if (!matchesServer) return false;
      if (!query) return true;

      const serverText = `${record.serverName} ${record.map}`.toLowerCase();
      if (serverText.includes(query)) return true;

      return record.mods.some((mod) => {
        const name = mod.name.toLowerCase();
        const workshopId = mod.steamWorkshopId?.toLowerCase() ?? '';
        return name.includes(query) || workshopId.includes(query);
      });
    });
  }, [records, searchTerm, serverFilter]);

  const toggleRecord = (recordId: string) => {
    setOpenRecordId((current) => (current === recordId ? null : recordId));
  };

  return (
    <section id="mod-inventory" aria-labelledby="server-mods-heading" className="mod-inventory">
      <header className="mod-inventory-heading">
        <h2 id="server-mods-heading">Launcher inventory</h2>
        <p>Search server names, maps, mod names, or Steam Workshop IDs.</p>
      </header>

      <div className="mod-inventory-controls">
        <label className="mod-inventory-search">
          <Search size={19} aria-hidden="true" />
          <input type="search" placeholder="Search server mods" aria-label="Search server mods" value={searchTerm} onChange={(event) => setSearchTerm(event.target.value)} />
        </label>
        <select value={serverFilter} onChange={(event) => setServerFilter(event.target.value)} aria-label="Filter mods by server">
          <option value="all">All servers</option>
          {serverOptions.map((name) => <option key={name} value={name}>{name}</option>)}
        </select>
      </div>

      <div className="mod-inventory-summary" aria-live="polite">
        <span><ShieldCheck size={16} aria-hidden="true" /> {verifiedCount} of {servers.length} servers verified</span>
        <span>{totalModsAcrossServers} mods across verified servers</span>
        {!loading && !error && <span>Showing {filteredRecords.length} of {records.length} servers</span>}
      </div>

      {loading && <p className="mod-inventory-message" role="status">Looking up launcher inventories…</p>}
      {!loading && error && <p className="mod-inventory-message" role="alert">{error}</p>}
      {!loading && !error && filteredRecords.length === 0 && (
        <p className="mod-inventory-message">No servers match. Try changing the server filter or shortening your search.</p>
      )}

      {!loading && !error && filteredRecords.length > 0 && (
        <div className="mod-inventory-list">
          {filteredRecords.map((record) => (
            <ModInventoryRow key={record.id} record={record} open={openRecordId === record.id} onToggle={() => toggleRecord(record.id)} />
          ))}
        </div>
      )}

      <footer className="mod-inventory-notes">
        <p><ListChecks size={17} aria-hidden="true" /> The inventory checks the DayZSA Launcher about every five minutes. Unreachable servers show as pending until the next successful query.</p>
        <p><TriangleAlert size={17} aria-hidden="true" /> Mods can affect gameplay mechanics, client performance, and stability.</p>
      </footer>
    </section>
  );
}

function ModInventoryRow({ record, open, onToggle }: { record: ServerModRecord; open: boolean; onToggle: () => void }) {
  const isVerified = record.modCount !== null;
  const previewMods = record.mods.slice(0, 4);
  const moreMods = record.mods.length - previewMods.length;
  const panelId = 'mod-record-' + record.id;

  return (
    <article className="mod-record">
      <h3>
        <button className="mod-record-toggle" type="button" onClick={onToggle} aria-controls={panelId} aria-expanded={open}>
          <span className="mod-record-title">
            <strong>{record.serverName}</strong>
            <small>{record.map}</small>
          </span>
          <span className="mod-record-status" data-verified={isVerified}>{isVerified ? 'Verified' : 'Pending'}</span>
          <span className="mod-record-count">{isVerified ? record.modCount + ' mods' : 'Unknown'}</span>
          <ChevronDown size={18} aria-hidden="true" />
        </button>
      </h3>

      {!open && previewMods.length > 0 && (
        <p className="mod-record-preview">
          {previewMods.map((mod) => mod.name).join(', ')}
          {moreMods > 0 && <span>, +{moreMods} more</span>}
        </p>
      )}

      <div className="mod-record-details" id={panelId} hidden={!open} inert={!open}>
        <h4>All mods</h4>
        {record.mods.length === 0 ? <p>No mod list returned for this server.</p> : (
          <ul className="mod-record-workshop">
            {record.mods.map((mod, index) => (
              <li key={(mod.steamWorkshopId || mod.name) + '-' + index}>
                <span>{mod.name}</span>
                {mod.steamWorkshopId && (
                  <a href={'https://steamcommunity.com/sharedfiles/filedetails/?id=' + mod.steamWorkshopId} target="_blank" rel="noopener noreferrer">
                    Workshop <span>{mod.steamWorkshopId}</span> <ArrowUpRight size={13} aria-hidden="true" />
                  </a>
                )}
              </li>
            ))}
          </ul>
        )}
        <dl className="mod-record-meta">
          <div><dt>Connect to</dt><dd><code>{record.endpoint}</code></dd></div>
          <div><dt>Source</dt><dd>{record.source}</dd></div>
          {record.lastVerified && (
            <div><dt>{isVerified ? 'Verified' : 'Checked'}</dt><dd><time dateTime={record.lastVerified}>{record.lastVerified}</time></dd></div>
          )}
        </dl>
        {record.error && <p className="mod-record-error">{record.error}</p>}
      </div>
    </article>
  );
}
