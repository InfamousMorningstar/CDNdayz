import { authenticateIngest } from '@/lib/ingest-auth';
import { getKV } from '@/lib/kv';
import { readIngestText } from '@/lib/session';
import { parseSeasonBatch } from '@/lib/season-input';
import { saveSeasonBatch } from '@/lib/season-store';

export async function POST(req: Request) {
  const auth = authenticateIngest('season', req);
  if (auth.status !== 200) return Response.json({ error: auth.error }, { status: auth.status });
  if (req.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    return Response.json({ error: 'Expected JSON' }, { status: 415 });
  }
  const text = await readIngestText(req, 262144).catch(() => null);
  if (text === null) return Response.json({ error: 'Invalid size' }, { status: 413 });
  const batch = parseSeasonBatch(text, Date.now());
  if (!batch) return Response.json({ error: 'Invalid season batch' }, { status: 400 });
  if (!auth.allows(batch.serverId)) return Response.json({ error: 'Wrong machine' }, { status: 403 });
  try {
    const kv = await getKV();
    if (!kv) throw new Error('Missing KV');
    return Response.json(await saveSeasonBatch(kv, batch));
  } catch {
    return Response.json({ error: 'Season storage unavailable' }, { status: 503 });
  }
}
