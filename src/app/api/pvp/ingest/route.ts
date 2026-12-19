/**
 * POST /api/pvp/ingest
 *
 * Receives a batch of PvP events from the parser-agent and persists them
 * to the KV store with dedupe.
 *
 * Auth: parser must send its machine or legacy PvP key in X-Ingest-Key.
 *
 * Request body:
 *   {
 *     "serverId": "nasdara-pvp",
 *     "events": [PvPEvent, ...]
 *   }
 *
 * Response: { accepted, duplicates, rejected, backend }
 */

import { NextRequest, NextResponse } from 'next/server';
import { ingestEvents, getStoreInfo, pvpServerIds } from '@/lib/pvp-store';
import { authenticateIngest } from '@/lib/ingest-auth';
import { readIngestText } from '@/lib/session';
import { parsePvPEvent } from '@/types/pvp';

const MAX_BATCH = 1000;
const MAX_BYTES = 1_048_576;

const validServerIds = new Set(pvpServerIds);

export async function POST(req: NextRequest): Promise<NextResponse> {
  const auth = authenticateIngest('pvp', req);
  if (auth.status !== 200) return NextResponse.json({ error: auth.error }, { status: auth.status });

  let body: unknown;
  try {
    const text = await readIngestText(req, MAX_BYTES);
    if (text === null) return NextResponse.json({ error: 'Batch too large' }, { status: 413 });
    body = JSON.parse(text);
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: 'Body must be an object' }, { status: 400 });
  }
  const { serverId, events } = body as { serverId?: unknown; events?: unknown };

  if (!Array.isArray(events)) {
    return NextResponse.json({ error: 'events must be an array' }, { status: 400 });
  }
  if (events.length > MAX_BATCH) {
    return NextResponse.json(
      { error: `Batch too large (max ${MAX_BATCH})` },
      { status: 413 },
    );
  }
  if (typeof serverId !== 'string' || !validServerIds.has(serverId)) {
    return NextResponse.json({ error: 'Unknown serverId' }, { status: 400 });
  }
  if (!auth.allows(serverId)) {
    return NextResponse.json({ error: 'Server not allowed for this key' }, { status: 403 });
  }

  const info = getStoreInfo();
  if (info.backend === 'unavailable') {
    return NextResponse.json({ error: 'PvP storage unavailable' }, { status: 503 });
  }
  const now = Date.now();
  const typedEvents = events.map(event => parsePvPEvent(event, serverId, now)).filter(event => event !== null);
  const result = await ingestEvents(serverId, typedEvents);
  result.rejected += events.length - typedEvents.length;

  return NextResponse.json({ ...result, backend: info.backend });
}
