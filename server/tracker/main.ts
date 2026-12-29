/** The tracker on the own server: one small process that never sleeps.
 *  - every 15 seconds: look at the player, to catch songs that get skipped
 *  - every 2 minutes: read Spotify's recently-played list
 *  - once a day and at start: read that list as far back as it goes */
import postgres from "npm:postgres@3.4.9";
import {
  fetchHistory,
  type HistoryPage,
  incomplete,
  prepare,
  time,
} from "../../supabase/functions/spotify-sync/core.ts";
import { createSpotify, RateLimited } from "./spotify.ts";
import { storeBatch, storeLook } from "./storage.ts";
import type { Player } from "./watch.ts";

const API = "https://api.spotify.com/v1/me/player";
const LOOK = 15_000, SYNC = 120_000, DAY = 86_400_000;
const STATE = "/state/refresh-token", ALIVE = "/tmp/alive";

function setting(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error("Missing " + name);
  return value;
}

const sql = postgres(setting("DB_URI"), {
  max: 2,
  connect_timeout: 10,
  onnotice: () => {},
  connection: {
    application_name: "music-tracker",
    statement_timeout: 30_000,
    lock_timeout: 10_000,
  },
});
const saved = await Deno.readTextFile(STATE).catch(() => "");
const spotify = createSpotify({
  id: setting("SPOTIFY_CLIENT_ID"),
  secret: setting("SPOTIFY_CLIENT_SECRET"),
  refresh: saved.trim() || setting("SPOTIFY_REFRESH_TOKEN"),
  onRotate: (refresh) => Deno.writeTextFile(STATE, refresh, { mode: 0o600 }),
});

/** Our own labels are safe to print; database errors may quote data. */
function label(error: unknown): string {
  if (error instanceof Error && /^Spotify\w+$/.test(error.message)) {
    return error.message;
  }
  const code = (error as { code?: unknown })?.code;
  return typeof code === "string" && /^\w+$/.test(code)
    ? "Database" + code
    : error instanceof Error && error.name === "TimeoutError"
    ? "SpotifyTimeout"
    : "SyncError";
}
const log = (...parts: unknown[]) =>
  console.log(new Date().toISOString(), ...parts);

async function look() {
  const player = await spotify(API) as Player | null;
  const inserted = await storeLook(sql, player, Date.now());
  if (inserted) log("skipped song saved");
}

async function sync(recovery: boolean) {
  const [run] = await sql`INSERT INTO public.music_sync_runs(status,mode,source)
    VALUES('running',${
    recovery ? "recovery" : "normal"
  },'server') RETURNING id`;
  try {
    // Observed songs do not show how far Spotify's own list was read.
    const [latest] =
      await sql`SELECT max(played_at)::text AS at FROM public.scrobbles
      WHERE ingest_sources<>ARRAY['observed']`;
    const watermark = time(latest?.at);
    const history = await fetchHistory(async (before) => {
      const url = new URL(API + "/recently-played?limit=50");
      if (before !== undefined) url.searchParams.set("before", String(before));
      return (await spotify(url.href) ?? {}) as HistoryPage;
    }, {
      cutoff: (watermark ?? Date.now()) - 7 * DAY,
      watermark,
      recovery,
    });
    const { plays, credits } = prepare(history.items);
    const inserted = await storeBatch(sql, plays, credits);
    const warning = incomplete(history, watermark);
    await sql`UPDATE public.music_sync_runs SET status=${
      warning ? "warning" : "success"
    },
      finished_at=now(),pages=${history.pages},fetched=${history.items.length},inserted=${inserted},
      newest_play=${plays.at(-1)?.played_at ?? latest?.at ?? null},
      stop_reason=${history.stopReason} WHERE id=${run.id}`;
    if (inserted || recovery || warning) {
      log(
        recovery ? "deep sync" : "sync",
        `fetched ${history.items.length}, new ${inserted}`,
        warning ? "- some plays may be missing" : "",
      );
    }
  } catch (error) {
    await sql`UPDATE public.music_sync_runs SET status='failed',finished_at=now(),
      error_code=${label(error)} WHERE id=${run.id}`.catch(() => {});
    throw error;
  }
}

const cleanup = () =>
  sql`DELETE FROM public.music_sync_runs
    WHERE source IN ('server','supabase_edge') AND started_at < now()-interval '14 days'`;

let running = true;
for (const signal of ["SIGTERM", "SIGINT"] as const) {
  Deno.addSignalListener(signal, () => {
    running = false;
  });
}

log("tracker started");
let nextSync = 0, nextDeep = 0, failures = 0;
while (running) {
  const started = Date.now();
  let wait = LOOK;
  try {
    await look();
    if (started >= nextSync) {
      const deep = started >= nextDeep;
      nextSync = started + SYNC;
      await sync(deep);
      if (deep) {
        nextDeep = started + DAY;
        await cleanup();
      }
    }
    if (failures) log("working again");
    failures = 0;
    await Deno.writeTextFile(ALIVE, "");
  } catch (error) {
    failures++;
    log("failed:", label(error));
    wait = error instanceof RateLimited
      ? error.seconds * 1000
      : Math.min(LOOK * failures, 5 * 60_000);
  }
  // Short naps, so that a stop request is answered at once.
  while (running && Date.now() < started + wait) {
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
}
await sql.end({ timeout: 5 });
log("tracker stopped");
