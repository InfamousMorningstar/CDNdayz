/**
 * GET /api/population/snapshot
 *
 * Records a snapshot for each server with a known status.
 * Calls GameDig directly (via shared query-servers lib) — no HTTP self-call needed.
 *
 * ── SCHEDULER ─────────────────────────────────────────────────────────────
 * Trigger this endpoint from an external scheduler (GitHub Actions workflow).
 *
 * To trigger manually:
 *   GET https://your-domain.com/api/population/snapshot
 *   Authorization: Bearer <CRON_SECRET>
 *
 * Environment variables:
 *   CRON_SECRET  — shared secret used by the scheduler and manual triggers.
 * ─────────────────────────────────────────────────────────────────────────
 */

import { NextRequest, NextResponse } from 'next/server';
import { queryAllServers } from '@/lib/query-servers';
import { matchesSecret } from '@/lib/session';
import { getPopulationStoreInfo, saveSnapshot } from '@/lib/population-store';
import type { PopulationSnapshot } from '@/types/intelligence';

async function collectSnapshots(req: NextRequest): Promise<NextResponse> {
  // ── Auth check ──────────────────────────────────────────────────────────
  // Scheduler and manual calls must send Authorization: Bearer <CRON_SECRET>
  const secret = process.env.CRON_SECRET;
  if (!secret || !matchesSecret(req.headers.get('Authorization'), `Bearer ${secret}`)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const storeInfo = getPopulationStoreInfo();
  if (storeInfo.backend === 'unavailable') {
    return NextResponse.json({ error: 'Population storage unavailable', storage: storeInfo }, { status: 503 });
  }

  // ── Query all servers directly (no HTTP round-trip) ─────────────────────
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

  // ── Persist one snapshot per server ─────────────────────────────────────
  const results = await Promise.allSettled(
    serverStatuses.map(async (server) => {
      if (server.status === 'unknown') return null;
      const snapshot: PopulationSnapshot = {
        serverId: server.id,
        serverName: server.name,
        timestamp,
        playerCount: server.status === 'online' ? (server.players ?? 0) : 0,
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

// GET/POST both supported for scheduler and manual/external triggers.
export const GET  = collectSnapshots;
export const POST = collectSnapshots;
