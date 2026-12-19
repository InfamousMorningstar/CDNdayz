/**
 * query-servers.ts
 *
 * Shared server-query logic used by both:
 *   - /api/servers          (live status for the UI)
 *   - /api/population/snapshot  (cron snapshot collector)
 *
 * Extracted here so neither route duplicates GameDig logic and the snapshot
 * collector does NOT need to self-call /api/servers over HTTP.
 */

import { GameDig } from 'gamedig';
import { getGameAddress, servers, ServerConfig, ServerStatus } from '@/lib/servers';

// ── Helpers ────────────────────────────────────────────────────────────────

const mapAliases: Record<string, string> = {
  chernarusplus: 'Chernarus',
  enoch: 'Livonia',
  deerisle: 'Deer Isle',
  hashima: 'Hashima',
  sakhal: 'Sakhal',
  namalsk: 'Namalsk',
  bitterroot: 'Bitterroot',
  banov: 'Banov',
  takistanplus: 'Takistan',
};

export function normalizeMapName(mapValue: string): string {
  const normalized = mapValue.trim().toLowerCase();
  return mapAliases[normalized] || mapValue;
}

// GameDig's `raw` fields vary by game and protocol, so treat them as unknown.
type QueryState = {
  name?: unknown;
  map?: unknown;
  players?: unknown;
  maxplayers?: unknown;
  raw?: Record<string, unknown>;
} | null | undefined;

export function getLiveServerName(state: unknown, fallback: string): string {
  const live = state as QueryState;
  const candidate =
    live?.name ||
    live?.raw?.hostname ||
    live?.raw?.name ||
    fallback;
  const safe = typeof candidate === 'string' ? candidate.trim() : fallback;
  return safe || fallback;
}

export function getLiveServerMap(state: unknown, fallback: string): string {
  const live = state as QueryState;
  const candidate =
    live?.map ||
    live?.raw?.map ||
    live?.raw?.mission ||
    fallback;
  const safe = typeof candidate === 'string' ? candidate.trim() : fallback;
  return normalizeMapName(safe || fallback);
}

function toNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string') {
    const n = Number(value.trim());
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function extractPlayers(result: unknown): number {
  const state = result as QueryState;
  const fromArray = Array.isArray(state?.players) ? state.players.length : null;
  const candidates = [
    fromArray,
    toNumber(state?.raw?.numplayers),
    toNumber(state?.raw?.players),
    toNumber(state?.raw?.clients),
    toNumber(state?.raw?.NumPlayers),
  ].filter((v): v is number => typeof v === 'number');

  return candidates.length > 0 ? Math.max(...candidates) : 0;
}

function extractMaxPlayers(result: unknown): number {
  const state = result as QueryState;
  const candidates = [
    toNumber(state?.maxplayers),
    toNumber(state?.raw?.maxplayers),
    toNumber(state?.raw?.sv_maxclients),
    toNumber(state?.raw?.MaxPlayers),
  ].filter((v): v is number => typeof v === 'number' && v >= 0);

  return candidates.length > 0 ? Math.max(...candidates) : 0;
}

export async function queryServer(server: ServerConfig): Promise<ServerStatus> {
  try {
    const state = await GameDig.query({
      type: server.type,
      host: server.host,
      port: server.port,
      givenPortOnly: true,
      maxRetries: 2,
      socketTimeout: 2000,
    });


    return {
      id: server.id,
      name: getLiveServerName(state, server.name),
      map: getLiveServerMap(state, server.map),
      players: extractPlayers(state),
      maxPlayers: extractMaxPlayers(state),
      ping: state.ping,
      connect: getGameAddress(server),
      status: 'online',
    };
  } catch (error) {
    console.error(
      `Failed to query ${server.name} (${server.host}:${server.port}):`,
      error instanceof Error ? error.message : error,
    );

    return {
      id: server.id,
      name: server.name,
      map: server.map,
      players: 0,
      maxPlayers: 0,
      ping: 0,
      connect: getGameAddress(server),
      status: 'unknown',
    };
  }
}

/**
 * Query all configured servers in parallel.
 * Safe to call from any route or background job.
 */
export async function queryAllServers(): Promise<ServerStatus[]> {
  return Promise.all(servers.map(queryServer));
}
