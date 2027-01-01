import type { Sql } from "npm:postgres@3.4.9";
import { type Credit, type Play, prepare } from "./core.ts";
import {
  observe,
  type Player,
  remember,
  type Session,
  type Skipped,
  tooShort,
  type Watched,
  watched,
} from "./watch.ts";

/** A song that was paused and lost from sight may be finished much later. If
 * nothing else was played in between, that ending belongs to the same play.
 * ingest/storage.py follows the same rule. */
const RESUMED = "3 hours";

type Inserted = {
  id: string;
  spotify_id: string | null;
  track_name: string;
  artist_name: string;
  played_at: Date | string;
};

/** Give new plays from Spotify's list their real length when we saw that they
 * were too short. They stay in the archive but do not count. */
async function measureShort(tx: Sql, rows: Inserted[]) {
  if (!rows.length) return;
  const [state] = await tx`SELECT session,recent
    FROM public.music_playback_watch WHERE singleton`;
  if (!state) return;
  const current = state.session as Session | null;
  const seen = [
    ...(state.recent as Watched[]),
    ...(current?.startedAt === undefined ? [] : [watched(current)]),
  ];
  for (const row of rows) {
    const ms = tooShort({
      id: row.spotify_id,
      name: row.track_name,
      artist: row.artist_name,
      playedAt: new Date(row.played_at).getTime(),
    }, seen);
    if (ms !== null) {
      await tx`UPDATE public.scrobbles SET ms_played=${ms} WHERE id=${row.id}`;
    }
  }
}

/** Use the Python importer/tracker's lock, track identity and +/-3 second match.
 * API writes fill metadata but never overwrite measured export duration/flags. */
export async function storeBatch(
  sql: Sql,
  plays: Play[],
  credits: Credit[],
): Promise<number> {
  return await sql.begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(734201911)`;
    let inserted = 0;
    if (plays.length) {
      const candidates = tx`SELECT * FROM jsonb_to_recordset(${
        tx.json(plays)
      }) AS c(
        track_name text,artist_name text,album_name text,played_at timestamptz,spotify_id text,
        image_url text,album_id text,artist_id text,duration_ms integer,source text)`;
      const match =
        tx`s.played_at BETWEEN c.played_at - interval '3 seconds' AND c.played_at + interval '3 seconds'
        AND (s.spotify_id=c.spotify_id OR ((s.spotify_id IS NULL OR c.spotify_id IS NULL)
          AND s.track_name=c.track_name AND s.artist_name=c.artist_name))`;
      // A song we saw being played has an estimated end. Once Spotify reports
      // it, keep one row and use Spotify's time instead of adding a second.
      await tx`WITH c AS (${candidates}), pairs AS (
        SELECT DISTINCT ON (s.id) s.id,c.played_at,c.spotify_id,
          abs(extract(epoch FROM s.played_at-c.played_at)) AS distance
        FROM c JOIN public.scrobbles s ON s.ingest_sources=ARRAY['observed']
          AND c.played_at > s.played_at - s.ms_played * interval '0.5 milliseconds'
          AND (c.played_at < s.played_at + interval '2 minutes' OR (s.skipped IS NULL
            AND c.played_at < s.played_at + ${RESUMED}::interval
            AND NOT EXISTS(SELECT 1 FROM public.scrobbles other WHERE other.played_at > s.played_at
              AND other.played_at < c.played_at - interval '3 seconds')
            AND NOT EXISTS(SELECT 1 FROM c other WHERE other.played_at > s.played_at
              AND other.played_at < c.played_at - interval '3 seconds')))
          AND (s.spotify_id=c.spotify_id OR (s.track_name=c.track_name AND s.artist_name=c.artist_name))
        WHERE NOT EXISTS(SELECT 1 FROM public.scrobbles known WHERE known.ingest_sources<>ARRAY['observed']
          AND known.spotify_id=c.spotify_id AND known.played_at BETWEEN c.played_at - interval '3 seconds'
            AND c.played_at + interval '3 seconds')
        ORDER BY s.id,distance
      ), nearest AS (
        SELECT DISTINCT ON (played_at,spotify_id) * FROM pairs ORDER BY played_at,spotify_id,distance
      ) UPDATE public.scrobbles s SET played_at=n.played_at,spotify_id=n.spotify_id,ms_played=NULL,skipped=NULL
        FROM nearest n WHERE s.id=n.id`;
      await tx`WITH c AS (${candidates}) UPDATE public.scrobbles s SET
        image_url=coalesce(s.image_url,c.image_url),album_id=coalesce(s.album_id,c.album_id),
        artist_id=coalesce(s.artist_id,c.artist_id),spotify_id=coalesce(s.spotify_id,c.spotify_id),
        duration_ms=coalesce(s.duration_ms,c.duration_ms),
        ingest_sources=ARRAY(SELECT DISTINCT unnest(s.ingest_sources || ARRAY[c.source]))
        FROM c WHERE ${match}`;
      const result =
        await tx`WITH c AS (${candidates}) INSERT INTO public.scrobbles(
        track_name,artist_name,album_name,played_at,spotify_id,image_url,album_id,artist_id,duration_ms,ingest_sources)
        SELECT c.track_name,c.artist_name,c.album_name,c.played_at,c.spotify_id,c.image_url,c.album_id,c.artist_id,
          c.duration_ms,ARRAY[c.source] FROM c
        WHERE NOT EXISTS(SELECT 1 FROM public.scrobbles s WHERE ${match})
        ON CONFLICT(played_at,spotify_id) DO NOTHING
        RETURNING id,spotify_id,track_name,artist_name,played_at`;
      inserted = result.length;
      await measureShort(tx as unknown as Sql, result as unknown as Inserted[]);
      // Ending again within 30 seconds means this round was shorter than that,
      // as when a mix transition is tried repeatedly. Keep it without counting.
      await tx`WITH c AS (${candidates}) UPDATE public.scrobbles s SET excluded='restarted'
        FROM c WHERE s.spotify_id=c.spotify_id AND s.ms_played IS NULL AND s.excluded IS NULL
          AND s.played_at BETWEEN c.played_at - interval '3 seconds' AND c.played_at + interval '30 seconds'
          AND EXISTS(SELECT 1 FROM public.scrobbles before WHERE before.spotify_id=s.spotify_id
            AND before.played_at<s.played_at AND before.played_at>s.played_at - interval '30 seconds')`;
    }
    if (credits.length) {
      const catalogue = tx`SELECT * FROM jsonb_to_recordset(${
        tx.json(credits)
      }) AS a(
        spotify_id text,position integer,artist_id text,artist_name text,is_featured boolean)`;
      await tx`WITH a AS (${catalogue}) DELETE FROM public.music_track_artists
        WHERE spotify_id IN (SELECT spotify_id FROM a)`;
      await tx`WITH a AS (${catalogue}) INSERT INTO public.music_track_artists(
        spotify_id,position,artist_id,artist_name,is_featured)
        SELECT spotify_id,position,artist_id,artist_name,is_featured FROM a`;
    }
    return inserted;
  });
}

/** Save a skipped song unless Spotify's own list already holds that play. */
export async function storeObserved(
  tx: Sql,
  play: Play,
  credits: Credit[],
  skipped: Skipped,
): Promise<number> {
  await tx`SELECT pg_advisory_xact_lock(734201911)`;
  const rows = await tx`INSERT INTO public.scrobbles(
    track_name,artist_name,album_name,played_at,spotify_id,image_url,album_id,artist_id,duration_ms,
    ms_played,skipped,ingest_sources)
    SELECT ${play.track_name},${play.artist_name},${play.album_name},${play.played_at}::timestamptz,
      ${play.spotify_id},${play.image_url},${play.album_id},${play.artist_id},${play.duration_ms}::integer,
      ${skipped.msPlayed}::integer,${
    skipped.unseen ? null : true
  }::boolean,ARRAY['observed']
    WHERE NOT EXISTS(SELECT 1 FROM public.scrobbles s
      WHERE s.played_at > ${play.played_at}::timestamptz - ${skipped.msPlayed}::integer * interval '0.5 milliseconds'
        AND (s.played_at < ${play.played_at}::timestamptz + interval '2 minutes' OR (${skipped.unseen}::boolean
          AND s.played_at < ${play.played_at}::timestamptz + ${RESUMED}::interval
          AND NOT EXISTS(SELECT 1 FROM public.scrobbles other WHERE other.played_at > ${play.played_at}::timestamptz
            AND other.played_at < s.played_at - interval '3 seconds')))
        AND (s.spotify_id=${play.spotify_id} OR (s.track_name=${play.track_name} AND s.artist_name=${play.artist_name})))
    ON CONFLICT(played_at,spotify_id) DO NOTHING RETURNING id`;
  if (rows.length && credits.length) {
    await tx`INSERT INTO public.music_track_artists(spotify_id,position,artist_id,artist_name,is_featured)
      SELECT spotify_id,position,artist_id,artist_name,is_featured FROM jsonb_to_recordset(${
      tx.json(credits)
    }) AS a(spotify_id text,position integer,artist_id text,artist_name text,is_featured boolean)
      WHERE NOT EXISTS(SELECT 1 FROM public.music_track_artists known WHERE known.spotify_id=a.spotify_id)`;
  }
  return rows.length;
}

/** Move the watched song on by one look. The row lock keeps overlapping looks
 * in order, and a late one is ignored. */
export async function storeLook(
  sql: Sql,
  player: Player | null,
  now: number,
): Promise<number> {
  return await sql.begin(async (tx) => {
    const scoped = tx as unknown as Sql;
    await tx`INSERT INTO public.music_playback_watch(singleton) VALUES(true) ON CONFLICT DO NOTHING`;
    const [state] =
      await tx`SELECT session,looked_at,recent FROM public.music_playback_watch WHERE singleton FOR UPDATE`;
    const last = state.looked_at ? new Date(state.looked_at).getTime() : null;
    if (last !== null && now <= last) return 0;
    const { session, skipped } = observe(
      state.session as Session | null,
      last,
      player,
      now,
    );
    // A private session clears what came before it as well.
    const recent = player?.device?.is_private_session ? [] : remember(
      state.recent as Watched[],
      state.session as Session | null,
      session,
    );
    await tx`UPDATE public.music_playback_watch SET looked_at=${
      new Date(now).toISOString()
    },session=${session ? tx.json(session as never) : null},recent=${
      tx.json(recent as never)
    } WHERE singleton`;
    if (!skipped) return 0;
    const { plays, credits } = prepare([{
      track: skipped.track,
      played_at: new Date(skipped.playedAt).toISOString(),
    }]);
    return plays.length
      ? await storeObserved(scoped, plays[0], credits, skipped)
      : 0;
  });
}
