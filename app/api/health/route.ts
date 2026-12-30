import { cookies } from "next/headers";
import { COOKIE_NAME, verifyToken } from "@/lib/auth";
import { sql } from "@/lib/db";
import { getBackupStatus } from "@/lib/discovery";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// A reachable database was never enough to prove the archive is still growing.
// The tracker can fail for hours while `SELECT 1` keeps answering, so the probe
// also reports when the last run finished and when the last play landed. Those
// are deliberately separate: a quiet listening day is not a broken tracker.
//
// Uptime monitors treat any 2xx as healthy, 207 included. `?strict=1` answers 503
// while the tracker is stale, so an ordinary monitor can raise the alert.
export async function GET(request: Request) {
  // A late backup counts as unhealthy too.
  const strict = new URL(request.url).searchParams.get("strict") === "1";
  const startedAt = performance.now();

  try {
    const [row] = await sql<{
      last_success: string | null;
      last_run_status: string | null;
      tracker_source: string | null;
      last_play: string | null;
      sync_recent: boolean | null;
      total_plays: string;
    }[]>`
      SELECT
        (SELECT max(finished_at) FROM public.music_sync_runs WHERE status IN ('success','warning')) AS last_success,
        (SELECT status FROM public.music_sync_runs ORDER BY started_at DESC LIMIT 1) AS last_run_status,
        (SELECT source FROM public.music_sync_runs ORDER BY started_at DESC LIMIT 1) AS tracker_source,
        (SELECT max(finished_at) > now() - CASE WHEN (SELECT source FROM public.music_sync_runs ORDER BY started_at DESC LIMIT 1) IN ('server','supabase_edge') THEN interval '10 minutes' ELSE interval '90 minutes' END FROM public.music_sync_runs
          WHERE status IN ('success','warning')) AS sync_recent,
        (SELECT max(played_at) FROM music_read.scrobbles) AS last_play,
        (SELECT count(*)::text FROM music_read.scrobbles) AS total_plays
    `;

    const backup = await getBackupStatus();
    const token = (await cookies()).get(COOKIE_NAME)?.value;
    const authorized = !!(token && process.env.SITE_PASSWORD &&
      await verifyToken(token, process.env.SITE_PASSWORD));
    const trackerHealthy = row.sync_recent === true && row.last_run_status !== "failed";
    const healthy = trackerHealthy && backup?.recent !== false;

    return Response.json(
      {
        ok: true,
        database: "reachable",
        tracker: row.last_success === null ? "unreported" : trackerHealthy ? "current" : "stale",
        ...(backup ? { backup: backup.recent ? "current" : "late" } : {}),
        ...(authorized ? {
          lastSyncAt: row.last_success,
          lastRunStatus: row.last_run_status,
          trackerSource: row.tracker_source,
          lastPlayAt: row.last_play,
          totalPlays: Number(row.total_plays),
        } : {}),
        region: process.env.VERCEL_REGION ?? (process.env.SITE_URL ? "own server" : "local"),
        databaseRttMs: Number((performance.now() - startedAt).toFixed(1)),
        timestamp: new Date().toISOString(),
      },
      { status: healthy ? 200 : strict ? 503 : 207, headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return Response.json(
      {
        ok: false,
        database: "unreachable",
        region: process.env.VERCEL_REGION ?? (process.env.SITE_URL ? "own server" : "local"),
        timestamp: new Date().toISOString(),
      },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
