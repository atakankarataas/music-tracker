import "server-only";
import { sql } from "@/lib/db";

// One song can carry several Spotify IDs. Any of them, or its title, must open
// the same page with the same total, so both forms resolve to `song_key` first.

/** For views grouped per song, where `entity_key` holds the song key. */
export function songKeyPredicate(value: string, byId: boolean) {
  return byId
    ? sql`entity_key = coalesce((SELECT song_key FROM public.music_songs WHERE spotify_id = ${value}), ${value})`
    : sql`entity_key IN (SELECT song_key FROM music_read.scrobbles WHERE track_name = ${value})`;
}

/** For individual plays. The array of IDs lets the spotify_id index be used. */
export function songPredicate(value: string, byId: boolean) {
  return byId
    ? sql`spotify_id = ANY(ARRAY(
        SELECT ${value}::text UNION
        SELECT version.spotify_id FROM public.music_songs opened
        JOIN public.music_songs version USING (song_key) WHERE opened.spotify_id = ${value}))`
    : sql`song_key IN (SELECT song_key FROM music_read.scrobbles WHERE track_name = ${value})`;
}
