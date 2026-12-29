import "server-only";
import { sql } from "@/lib/db";

export type ListeningEras = {
  /** First day of every quarter, from the first play to the current one. */
  quarters: string[];
  /** Ordered by when each artist peaked, so the list reads as a timeline. */
  artists: { name: string; plays: number[]; peak: number }[];
};

/** Quarterly plays of the most played artists, with the same artist credit
 * weights and Istanbul calendar as every other page. */
export async function getListeningEras(limit = 8): Promise<ListeningEras> {
  const [row] = await sql<{ quarters: string[] | null; artists: { name: string; plays: number[] }[] | null }[]>`
    WITH releases AS MATERIALIZED (
      SELECT date_trunc('quarter', played_at AT TIME ZONE 'Europe/Istanbul')::date AS quarter,
        spotify_id COLLATE "C" AS spotify_id, artist_name COLLATE "C" AS artist_name, count(*)::int AS n
      FROM music_read.scrobbles GROUP BY 1,2,3
    ), credited AS MATERIALIZED (
      SELECT coalesce(c.artist_name, r.artist_name) COLLATE "C" AS name, r.quarter,
        sum(r.n * music_read.artist_credit_weight(c.position::smallint))::double precision AS plays
      FROM releases r LEFT JOIN (
        SELECT spotify_id COLLATE "C" AS spotify_id, artist_id, max(artist_name) AS artist_name, min(position) AS position
        FROM public.music_track_artists GROUP BY 1,2
      ) c ON c.spotify_id = r.spotify_id
      GROUP BY 1,2
    ), leaders AS (
      SELECT name, sum(plays) AS total FROM credited GROUP BY name ORDER BY total DESC, name LIMIT ${limit}
    ), quarters AS (
      SELECT day::date AS quarter FROM generate_series(
        (SELECT min(quarter) FROM releases)::timestamp,
        date_trunc('quarter', now() AT TIME ZONE 'Europe/Istanbul'), interval '3 months') AS day
    )
    SELECT (SELECT json_agg(quarter::text ORDER BY quarter) FROM quarters) AS quarters,
      (SELECT json_agg(json_build_object('name', name, 'plays', series) ORDER BY total DESC) FROM (
        SELECT l.name, l.total, json_agg(coalesce(c.plays, 0) ORDER BY q.quarter) AS series
        FROM leaders l CROSS JOIN quarters q
        LEFT JOIN credited c ON c.name = l.name AND c.quarter = q.quarter
        GROUP BY l.name, l.total
      ) item) AS artists
  `;
  const artists = (row?.artists ?? [])
    .map((artist) => ({ ...artist, peak: artist.plays.indexOf(Math.max(...artist.plays)) }))
    .sort((a, b) => a.peak - b.peak);
  return { quarters: row?.quarters ?? [], artists };
}
