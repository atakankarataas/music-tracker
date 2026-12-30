-- Plays that stay in the archive without counting, for example a Spotify Mix
-- transition that was tried over and over. Clearing the value counts them again.
--   'mix'       marked by hand
--   'restarted' set by the tracker when the same song ended again within 30
--               seconds; a length from an export overrules it
ALTER TABLE public.scrobbles ADD COLUMN IF NOT EXISTS excluded text
  CHECK (excluded IN ('mix','restarted'));

CREATE OR REPLACE VIEW music_read.scrobbles WITH (security_invoker=true) AS
SELECT s.id,s.track_name,s.artist_name,s.album_name,s.played_at,s.spotify_id,s.created_at,s.image_url,
  s.album_id,s.artist_id,s.artist_genres,s.mood_label,s.accent_color,s.ingest_sources,s.ms_played,
  s.duration_ms,s.skipped,s.offline,s.incognito_mode,1.0 AS play_weight,
  COALESCE(song.song_key,s.spotify_id,md5(s.track_name || chr(31) || s.artist_name)) COLLATE "C" AS song_key
FROM public.scrobbles s LEFT JOIN public.music_songs song ON song.spotify_id=s.spotify_id
WHERE (s.ms_played IS NULL OR s.ms_played>30000) AND s.incognito_mode IS NOT TRUE
  AND (s.excluded IS NULL OR (s.excluded='restarted' AND s.ms_played IS NOT NULL));
