-- What the site may touch. Matches the grants the migrations made on Supabase.
REVOKE ALL ON ALL TABLES IN SCHEMA public, music_read FROM PUBLIC, music_web_reader;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA music_read FROM PUBLIC;
REVOKE ALL ON FUNCTION public.music_login_allowed(text), public.music_song_title(text),
  public.music_refresh_songs(text[]), public.music_songs_from_credits(),
  public.music_apply_known_genres() FROM PUBLIC;
GRANT USAGE ON SCHEMA public, music_read TO music_web_reader;
GRANT SELECT ON ALL TABLES IN SCHEMA music_read TO music_web_reader;
GRANT SELECT ON public.scrobbles, public.music_artist_genres, public.music_songs,
  public.music_sync_runs, public.music_track_artists TO music_web_reader;
-- Restoring a backup from before 0023 leaves this table to the next deploy.
SELECT 'GRANT SELECT ON public.music_backup_status TO music_web_reader'
  WHERE to_regclass('public.music_backup_status') IS NOT NULL \gexec
GRANT SELECT, INSERT, UPDATE, DELETE ON public.music_notes TO music_web_reader;
GRANT SELECT, INSERT, UPDATE ON public.music_playlist_exports TO music_web_reader;
GRANT EXECUTE ON FUNCTION public.music_login_allowed(text), public.music_song_title(text),
  music_read.artist_credit_weight(smallint) TO music_web_reader;
