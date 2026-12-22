// Saves the player count for every server we can reach. A GitHub Action calls this.
// To run it by hand: GET this URL with "Authorization: Bearer <CRON_SECRET>".

import { NextRequest, NextResponse } from 'next/server';
import { queryAllServers } from '@/lib/query-servers';
import { matchesSecret } from '@/lib/session';
import { getPopulationStoreInfo, saveSnapshot } from '@/lib/population-store';
import { servers } from '@/lib/servers';
import type { PopulationSnapshot } from '@/types/intelligence';

async function collectSnapshots(req: NextRequest): Promise<NextResponse> {
  const secret = process.env.CRON_SECRET;
  if (!secret || !matchesSecret(req.headers.get('Authorization'), `Bearer ${secret}`)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const storeInfo = getPopulationStoreInfo();
  if (storeInfo.backend === 'unavailable') {
    return NextResponse.json({ error: 'Population storage unavailable', storage: storeInfo }, { status: 503 });
  }

  const timestamp = Date.now();
  let serverStatuses: Awaited<ReturnType<typeof queryAllServers>>;
  try {
    serverStatuses = await queryAllServers();
  } catch (err) {
    console.error('[population/snapshot] queryAllServers failed:', err);
    return NextResponse.json({ error: 'Could not query servers' }, {
      status: 500, headers: { 'X-Snapshot-Retryable': '1' },
    });
  }

  const results = await Promise.allSettled(
    serverStatuses.map(async (server) => {
      if (server.status === 'unknown' || (server.status === 'online' &&
        (!Number.isSafeInteger(server.players) || server.players < 0))) return null;
      const snapshot: PopulationSnapshot = {
        serverId: server.id,
        serverName: servers.find(item => item.id === server.id)?.name ?? server.id,
        timestamp,
        playerCount: server.status === 'online' ? server.players : 0,
        maxPlayers: server.maxPlayers ?? 0,
        status: server.status,
      };
      return await saveSnapshot(snapshot) ? server.id : null;
    }),
  );

  const summary = results.map((r, i) => ({
    id: serverStatuses[i].id,
    saved: r.status === 'fulfilled' && r.value !== null,
    skipped: r.status === 'fulfilled' && r.value === null,
    reason: r.status === 'rejected' ? String((r as PromiseRejectedResult).reason) : undefined,
  }));

  const failed = summary.filter((item) => !item.saved && !item.skipped);
  if (failed.length > 0 && failed.length === summary.length) {
    return NextResponse.json(
      {
        timestamp,
        storage: storeInfo,
        error: 'One or more snapshots failed to persist',
        results: summary,
      },
      { status: 500 },
    );
  }

  return NextResponse.json({ timestamp, storage: storeInfo, results: summary });
}

// Works with GET or POST so you can run it by hand.
export const GET  = collectSnapshots;
export const POST = collectSnapshots;
