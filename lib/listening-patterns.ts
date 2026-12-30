import "server-only";
import { sql } from "@/lib/db";

export type ListeningPatterns = {
  total: number; artists: number; tracks: number; active_days: number;
  longest_streak: number; new_artists: number; top_five: number;
  peak_day: string | null; peak_plays: number; measured_plays: number; minutes: number;
  dayparts: { label: string; value: number }[];
};

/** All metrics use the same inclusive Istanbul calendar window. */
export async function getListeningPatterns(start: string | null, end: string, wrapped = false) {
  const [row] = await sql<ListeningPatterns[]>`
    WITH plays AS MATERIALIZED (
      SELECT song_key, spotify_id COLLATE "C" AS spotify_id, artist_name, ms_played, duration_ms,
        (played_at AT TIME ZONE 'Europe/Istanbul')::date AS day,
        extract(hour FROM played_at AT TIME ZONE 'Europe/Istanbul')::int AS hour
      FROM music_read.scrobbles
      WHERE (${start}::date IS NULL OR played_at >= ${start}::date::timestamp AT TIME ZONE 'Europe/Istanbul')
        AND played_at < (${end}::date+1)::timestamp AT TIME ZONE 'Europe/Istanbul'
        AND (${!wrapped} OR ((ms_played IS NULL OR ms_played > 30000) AND incognito_mode IS NOT TRUE))
    ), credits AS MATERIALIZED (
      SELECT spotify_id COLLATE "C" AS spotify_id,artist_id,max(artist_name) COLLATE "C" AS artist_name,min(position) AS position
      FROM public.music_track_artists GROUP BY 1,2
    ), releases AS MATERIALIZED (
      -- One row per track release, so artist credits join 18,000 rows instead
      -- of every play.
      SELECT row_number() OVER () AS release, spotify_id, artist_name, n FROM (
        SELECT spotify_id, artist_name COLLATE "C" AS artist_name, count(*)::int AS n FROM plays GROUP BY 1,2
      ) grouped
    ), credited AS MATERIALIZED (
      SELECT r.release, r.n, coalesce(c.artist_name,r.artist_name) AS artist_name,
        r.n*music_read.artist_credit_weight(c.position::smallint) AS weight
      FROM releases r LEFT JOIN credits c ON c.spotify_id=r.spotify_id
    ), leaders AS (
      SELECT artist_name FROM credited GROUP BY artist_name
      ORDER BY sum(weight) DESC,artist_name COLLATE "default" LIMIT 5
    ), days AS (
      SELECT day,count(*)::int AS plays FROM plays GROUP BY day
    ), islands AS (
      SELECT day, day - row_number() OVER (ORDER BY day)::int AS island FROM days
    ), first_artists AS (
      SELECT coalesce(c.artist_name,f.artist_name) AS artist_name,min(f.first_play) AS first_play
      FROM (SELECT spotify_id COLLATE "C" AS spotify_id,artist_name COLLATE "C" AS artist_name,min(played_at) AS first_play
        FROM music_read.scrobbles GROUP BY 1,2) f
      LEFT JOIN credits c ON c.spotify_id=f.spotify_id GROUP BY 1
    ), parts AS (
      SELECT CASE WHEN hour<6 THEN 0 WHEN hour<12 THEN 1 WHEN hour<18 THEN 2 ELSE 3 END AS part,
        count(*)::int AS value FROM plays GROUP BY 1
    )
    SELECT count(*)::int AS total, (SELECT count(DISTINCT artist_name)::int FROM credited) AS artists,
      (SELECT count(*)::int FROM (SELECT 1 FROM plays GROUP BY song_key) songs) AS tracks,
      (SELECT count(*)::int FROM days) AS active_days,
      coalesce((SELECT max(length)::int FROM (SELECT count(*) AS length FROM islands GROUP BY island) streaks),0) AS longest_streak,
      (SELECT count(*)::int FROM first_artists WHERE (${start}::date IS NULL OR first_play >= ${start}::date::timestamp AT TIME ZONE 'Europe/Istanbul')
        AND first_play < (${end}::date+1)::timestamp AT TIME ZONE 'Europe/Istanbul') AS new_artists,
      (SELECT coalesce(sum(n),0)::int FROM releases WHERE release IN
        (SELECT release FROM credited WHERE artist_name IN (SELECT artist_name FROM leaders))) AS top_five,
      (SELECT day::text FROM days ORDER BY plays DESC,day DESC LIMIT 1) AS peak_day,
      coalesce((SELECT max(plays) FROM days),0) AS peak_plays,
      count(ms_played)::int AS measured_plays,
      -- Spotify's own list has no listening time, so those plays count as the whole song.
      coalesce(round(sum(coalesce(ms_played,duration_ms))/60000.0),0)::int AS minutes,
      (SELECT json_agg(json_build_object('label',label,'value',coalesce(value,0)) ORDER BY ordinal)
        FROM (VALUES (0,'After midnight'),(1,'Morning'),(2,'Afternoon'),(3,'Evening')) labels(ordinal,label)
        LEFT JOIN parts ON part=ordinal) AS dayparts
    FROM plays
  `;
  return row;
}
