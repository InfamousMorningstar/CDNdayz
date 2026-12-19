import { authenticateIngest } from '@/lib/ingest-auth';
import { readIngestText } from '@/lib/session';
import { NextResponse } from 'next/server';
import { parseCounts, saveCounts } from '@/lib/population-engine';
import { servers } from '@/lib/servers';

const MAX_BYTES = 16_384;

export async function POST(request: Request) {
  const auth = authenticateIngest('population', request);
  if (auth.status !== 200) return NextResponse.json({ error: auth.error }, { status: auth.status });

  let body;
  try {
    const text = await readIngestText(request, MAX_BYTES);
    if (text === null) return NextResponse.json({ error: 'Invalid batch size' }, { status: 413 });
    body = JSON.parse(text);
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }
  const now = Date.now();
  const parsed = parseCounts(body?.events, now);
  if (!parsed || Object.keys(body).some(k => k !== 'serverId' && k !== 'events')) {
    return NextResponse.json({ error: 'Invalid population batch' }, { status: 400 });
  }
  if (!servers.some(s => s.id === body.serverId)) {
    return NextResponse.json({ error: 'Unknown serverId' }, { status: 400 });
  }
  if (!auth.allows(body.serverId)) {
    return NextResponse.json({ error: 'Server not allowed for this key' }, { status: 403 });
  }
  if (!body.events.length) return NextResponse.json({ accepted: 0, rejected: 0 });

  try {
    const accepted = await saveCounts(body.serverId, parsed.samples, now);
    return NextResponse.json({ accepted, rejected: parsed.rejected + parsed.accepted - accepted });
  } catch {
    return NextResponse.json({ error: 'Population storage unavailable' }, { status: 503 });
  }
}
