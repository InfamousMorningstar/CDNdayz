// What a PvP event looks like. The parser sends these, so if you change something
// here change AdmParser.parse_line in parser/parser.py too.

type PvPEventKind = 'kill' | 'connect' | 'disconnect';

export interface PvPEvent {
  /** Same event always gets the same ID, that's how we skip duplicates. */
  id: string;
  /** From src/lib/servers.ts */
  serverId: string;
  /** ms */
  ts: number;
  kind: PvPEventKind;

  killerId?: string;
  killerName?: string;
  victimId?: string;
  victimName?: string;
  weapon?: string;
  /** meters */
  distance?: number;
  headshot?: boolean;
  killerIsAI?: boolean;
  victimIsAI?: boolean;
  /** Like "Mercenaries". Only for AI. */
  killerFaction?: string;
  /** Only for AI. */
  victimFaction?: string;

  playerId?: string;
  playerName?: string;
}

function boundedString(value: unknown, max: number): value is string {
  return typeof value === 'string' && value.length <= max && value.trim().length > 0;
}

/** Only keeps the fields we know. Old imports don't check how old an event is. */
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
  // The parser sends null for melee and shots it couldn't measure.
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
  /** meters, longest kill in this period */
  longestShot: number;
  /** what they used for it */
  longestShotWeapon?: string;
  /** who they hit */
  longestShotVictim?: string;
  /** when */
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
