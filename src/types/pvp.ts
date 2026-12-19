// src/types/pvp.ts
//
// Canonical PvP event schema shared between the website ingest endpoint
// and the parser-agent that ships events from DayZ server boxes.
// Keep this file in sync with `parser/parser.py::Event` if you add fields.

export type PvPEventKind = 'kill' | 'connect' | 'disconnect';

export interface PvPEvent {
  /** sha1(serverId|ts|kind|killer|victim|weapon) — used for dedupe. */
  id: string;
  /** Server id from src/lib/servers.ts */
  serverId: string;
  /** Unix epoch milliseconds */
  ts: number;
  kind: PvPEventKind;

  // ── kill ────────────────────────────────────────────
  killerId?: string;
  killerName?: string;
  victimId?: string;
  victimName?: string;
  weapon?: string;
  /** meters */
  distance?: number;
  headshot?: boolean;
  /** True when the killer is an AI bot rather than a player. */
  killerIsAI?: boolean;
  /** True when the victim is an AI bot rather than a player. */
  victimIsAI?: boolean;
  /** Faction name for the AI killer (e.g. "Mercenaries"). Absent for humans. */
  killerFaction?: string;
  /** Faction name for the AI victim. Absent for humans. */
  victimFaction?: string;

  // ── connect / disconnect ────────────────────────────
  playerId?: string;
  playerName?: string;
}

function boundedString(value: unknown, max: number): value is string {
  return typeof value === 'string' && value.length <= max && value.trim().length > 0;
}

/** Rebuild from known fields only. Historical migrations omit the upload time window. */
export function parsePvPEvent(input: unknown, serverId: string, now?: number): PvPEvent | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const row = input as Record<string, unknown>;
  const { id, ts, kind } = row;
  if (!boundedString(id, 128) || row.serverId !== serverId ||
      typeof ts !== 'number' || !Number.isSafeInteger(ts) || ts <= 0 ||
      (now !== undefined && (ts <= now - 30 * 86_400_000 || ts >= now + 300_000)) ||
      (kind !== 'kill' && kind !== 'connect' && kind !== 'disconnect')) return null;

  const event: PvPEvent = { id, serverId, ts, kind };
  for (const key of ['killerId', 'victimId', 'playerId', 'weapon', 'killerName', 'victimName',
    'playerName', 'killerFaction', 'victimFaction'] as const) {
    const value = row[key];
    if (value === undefined) continue;
    if (!boundedString(value, key.endsWith('Id') || key === 'weapon' ? 128 : 64)) return null;
    event[key] = value;
  }
  for (const key of ['headshot', 'killerIsAI', 'victimIsAI'] as const) {
    const value = row[key];
    if (value === undefined) continue;
    if (typeof value !== 'boolean') return null;
    event[key] = value;
  }
  // The Python agent emits null for unmeasured shots and melee kills.
  const distance = row.distance;
  if (distance != null) {
    if (typeof distance !== 'number' || !Number.isFinite(distance) || distance < 0 || distance > 100_000) return null;
    event.distance = distance;
  }
  if (kind === 'kill') {
    if ((!event.killerIsAI && (!event.killerId || !event.killerName)) ||
        (!event.victimIsAI && (!event.victimId || !event.victimName))) return null;
  } else if (!event.playerId || !event.playerName) return null;
  return event;
}

export interface PlayerAggregate {
  playerId: string;
  playerName: string;
  kills: number;
  deaths: number;
  headshots: number;
  /** minutes */
  playtime: number;
  lastSeenTs: number;
  isOnline: boolean;
  /** meters — best confirmed kill distance for this player in the period */
  longestShot: number;
  /** weapon used for the longestShot, if known */
  longestShotWeapon?: string;
  /** victim of the longestShot, if known */
  longestShotVictim?: string;
  /** timestamp of the longestShot, if known */
  longestShotTs?: number;
}

export interface LongestShotRecord {
  distance: number;
  killerId: string;
  killerName: string;
  victimName: string;
  weapon: string;
  ts: number;
  serverId: string;
}

export type LeaderboardPeriod = 'daily' | 'weekly' | 'monthly' | 'alltime';
