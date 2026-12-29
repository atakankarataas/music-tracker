import "server-only";

import type { ChartPoint, EntityItem, RecentPlay } from "@/lib/data";
import { sql } from "@/lib/db";
import { calendarRange, PERIOD_DAYS } from "@/lib/periods";

export const HOME_PERIODS = ["7d", "30d", "90d", "180d", "365d", "all", "custom", "wrapped"] as const;
export type HomePeriod = (typeof HOME_PERIODS)[number];

export type HomePeriodData = {
  period: HomePeriod;
  start: string;
  end: string;
  archiveTotalPlays: number;
  archiveFirstPlay: string | null;
  totalPlays: number;
  artists: number;
  albums: number;
  tracks: number;
  topArtists: EntityItem[];
  topAlbums: EntityItem[];
  topTracks: EntityItem[];
  recent: RecentPlay[];
  activity: ChartPoint[];
  activityUnit: "day" | "month" | "year";
};

type HomePeriodRow = {
  start_day: string;
  end_day: string;
  archive_total_plays: string;
  archive_first_play: string | null;
  total_plays: string;
  artists: string;
  albums: string;
  tracks: string;
  top_artists: EntityItem[];
  top_albums: EntityItem[];
  top_tracks: EntityItem[];
  recent: RecentPlay[];
  activity: ChartPoint[];
};

export function parseHomePeriod(value: string | undefined): HomePeriod {
  return HOME_PERIODS.includes(value as HomePeriod) ? value as HomePeriod : "30d";
}

function dayDistance(start: string, end: string) {
  return Math.floor((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86_400_000);
}

async function loadHomePeriodData(
  period: HomePeriod,
  requestedStart: string,
  requestedEnd: string,
  wrapped = false,
): Promise<HomePeriodData> {
  const range = calendarRange(period, requestedStart, requestedEnd);
  period = range.period;
  const customStart = range.start ?? range.end;
  const customEnd = range.end;
  const span = (period === "custom" || period === "wrapped")
    ? dayDistance(customStart, customEnd) + 1
    : PERIOD_DAYS[period as keyof typeof PERIOD_DAYS] ?? 3_650;
  const activityUnit: HomePeriodData["activityUnit"] = period === "all" || span > 730
    ? "year"
    : span > 60 ? "month" : "day";
  const bucket = activityUnit === "day"
    ? sql`date_trunc('day', played_at AT TIME ZONE 'Europe/Istanbul')`
    : activityUnit === "month"
      ? sql`date_trunc('month', played_at AT TIME ZONE 'Europe/Istanbul')`
      : sql`date_trunc('year', played_at AT TIME ZONE 'Europe/Istanbul')`;
  const bucketLabel = activityUnit === "day"
    ? sql`to_char(bucket, 'DD Mon')`
    : activityUnit === "month"
      ? sql`to_char(bucket, 'Mon YY')`
      : sql`to_char(bucket, 'YYYY')`;


  const dateRange = period === "all" ? sql`true` : sql`
    s.played_at >= ${customStart}::date::timestamp AT TIME ZONE 'Europe/Istanbul'
    AND s.played_at < (${customEnd}::date + 1)::timestamp AT TIME ZONE 'Europe/Istanbul'`;

  const [row] = await sql<HomePeriodRow[]>`
    WITH bounds AS (
      SELECT
        CASE
          WHEN ${period} = 'all' THEN COALESCE(
            (SELECT (min(played_at) AT TIME ZONE 'Europe/Istanbul')::date FROM music_read.scrobbles),
            (now() AT TIME ZONE 'Europe/Istanbul')::date
          )
          ELSE ${customStart}::date
        END AS start_day,
        CASE
          WHEN ${period} = 'custom' THEN ${customEnd}::date
          ELSE (now() AT TIME ZONE 'Europe/Istanbul')::date
        END AS end_day
    ),
    -- Read twice, each time for a few columns. Materializing it instead wrote
    -- every column of the whole archive to disk for "All time".
    filtered AS NOT MATERIALIZED (
      SELECT s.*
      FROM music_read.scrobbles s
      WHERE ${dateRange}
        AND (${!wrapped} OR ((s.ms_played IS NULL OR s.ms_played > 30000) AND s.incognito_mode IS NOT TRUE))
    ),
    -- Reduce 150,000 plays to one row per track release first. Every ranking
    -- and total below then works on those rows, not on the plays again.
    releases AS MATERIALIZED (
      SELECT song_key, spotify_id COLLATE "C" AS spotify_id, artist_name COLLATE "C" AS artist_key,
        CASE WHEN album_name IS NOT NULL
          THEN coalesce(album_id,md5(album_name||chr(31)||artist_name)) END COLLATE "C" AS album_key,
        max(track_name) AS track_name, max(artist_name) AS artist_name, max(artist_id) AS artist_id,
        max(album_name) AS album_name, max(album_id) AS album_id, max(image_url) AS image_url,
        count(*)::int AS n
      FROM filtered GROUP BY 1,2,3,4
    ),
    songs AS MATERIALIZED (
      SELECT song_key, max(track_name) AS name, max(artist_name) AS secondary, sum(n)::int AS plays,
        max(image_url) AS "imageUrl", max(spotify_id COLLATE "default") AS id
      FROM releases GROUP BY song_key
    ),
    album_groups AS MATERIALIZED (
      SELECT album_key, max(album_name) AS name, max(artist_name) AS secondary, sum(n)::int AS plays,
        max(image_url) AS "imageUrl", max(album_id) AS id
      FROM releases WHERE album_key IS NOT NULL GROUP BY album_key
    ),
    artist_groups AS MATERIALIZED (
      SELECT coalesce(c.artist_name,r.artist_name) COLLATE "C" AS name_key,
        max(coalesce(c.artist_name,r.artist_name)) AS name,
        sum(r.n*music_read.artist_credit_weight(c.position::smallint))::double precision AS plays,
        max(r.image_url) AS "imageUrl", max(coalesce(c.artist_id,r.artist_id)) AS id
      FROM releases r
      LEFT JOIN (
        SELECT spotify_id,artist_id,max(artist_name) AS artist_name,min(position) AS position
        FROM public.music_track_artists GROUP BY spotify_id,artist_id
      ) c ON c.spotify_id=r.spotify_id
      GROUP BY 1
    ),
    totals AS (
      SELECT (SELECT coalesce(sum(n),0)::bigint FROM releases) AS total_plays,
        (SELECT count(*)::bigint FROM artist_groups) AS artists,
        (SELECT count(*)::bigint FROM album_groups) AS albums,
        (SELECT count(*)::bigint FROM songs) AS tracks
    ),
    archive AS (
      -- The archive-wide headline uses the same live eligibility view as the
      -- selected period, without an independently stale rollup snapshot.
      SELECT CASE WHEN ${period} = 'all' THEN (SELECT total_plays FROM totals)
          ELSE (SELECT count(*)::bigint FROM music_read.scrobbles) END AS total_plays,
        (SELECT min(played_at) FROM music_read.scrobbles) AS first_play
    ),
    artist_rank AS (
      SELECT name, plays, "imageUrl", id FROM artist_groups ORDER BY plays DESC,name LIMIT 5
    ),
    album_rank AS (
      SELECT name, secondary, plays, "imageUrl", id FROM album_groups
      ORDER BY plays DESC, name, secondary, id LIMIT 20
    ),
    track_rank AS (
      SELECT name, secondary, plays, "imageUrl", id FROM songs
      ORDER BY plays DESC, name, secondary, id LIMIT 20
    ),
    activity_counts AS (
      SELECT ${bucket} AS bucket, count(*)::int AS value
      FROM filtered
      GROUP BY 1
      ORDER BY 1
    ), activity AS (
      SELECT series.bucket, coalesce(counts.value, 0) AS value FROM bounds,
      LATERAL generate_series(date_trunc(${activityUnit}, bounds.start_day::timestamp),
        date_trunc(${activityUnit}, bounds.end_day::timestamp),
        ('1 ' || ${activityUnit})::interval) AS series(bucket)
      LEFT JOIN activity_counts counts ON counts.bucket = series.bucket
    )
    SELECT
      bounds.start_day::text,
      bounds.end_day::text,
      archive.total_plays::text AS archive_total_plays,
      archive.first_play::text AS archive_first_play,
      totals.total_plays::text,
      totals.artists::text,
      totals.albums::text,
      totals.tracks::text,
      COALESCE((SELECT json_agg(artist_rank ORDER BY plays DESC, name) FROM artist_rank), '[]'::json) AS top_artists,
      COALESCE((SELECT json_agg(album_rank ORDER BY plays DESC, name) FROM album_rank), '[]'::json) AS top_albums,
      COALESCE((SELECT json_agg(track_rank ORDER BY plays DESC, name) FROM track_rank), '[]'::json) AS top_tracks,
      COALESCE((
        SELECT json_agg(item ORDER BY item."playedAt" DESC)
        FROM (
          SELECT track_name AS "trackName", artist_name AS "artistName",
            played_at::text AS "playedAt", image_url AS "imageUrl", spotify_id AS "spotifyId"
          FROM music_read.scrobbles
          ORDER BY played_at DESC
          LIMIT 10
        ) item
      ), '[]'::json) AS recent,
      COALESCE((SELECT json_agg(json_build_object('label', ${bucketLabel}, 'value', value) ORDER BY bucket) FROM activity), '[]'::json) AS activity
    FROM bounds
    CROSS JOIN totals
    CROSS JOIN archive
  `;

  if (!row) throw new Error("The selected listening period could not be loaded");

  return {
    period,
    start: row.start_day,
    end: row.end_day,
    archiveTotalPlays: Number(row.archive_total_plays),
    archiveFirstPlay: row.archive_first_play,
    totalPlays: Number(row.total_plays),
    artists: Number(row.artists),
    albums: Number(row.albums),
    tracks: Number(row.tracks),
    topArtists: row.top_artists ?? [],
    topAlbums: row.top_albums ?? [],
    topTracks: row.top_tracks ?? [],
    recent: row.recent ?? [],
    activity: row.activity ?? [],
    activityUnit,
  };
}

export function getHomePeriodData(period: HomePeriod, start = "", end = "", wrapped = false) {
  // Listening data is append-only and the home route is explicitly dynamic.
  // Keeping this behind unstable_cache made a hard reload and an App Router
  // navigation disagree: the latter could reuse a prefetched, minute-old RSC
  // payload. Always run the query for the request instead.
  return loadHomePeriodData(period, start, end, wrapped);
}
