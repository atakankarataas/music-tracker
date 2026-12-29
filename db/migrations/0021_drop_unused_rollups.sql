-- Every page reads the live music_read views since 0017. The materialized
-- snapshots behind the old pages were still refreshed around the clock: about
-- 55 minutes of database work a day for 136 MB that nothing reads.
--
-- They hold derived data only. Recreating them means running the CREATE
-- statements of 0006 and 0007 again. No CASCADE: if anything did depend on one,
-- this must fail instead of removing it too.
SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname IN (
  'refresh-music-totals', 'refresh-music-daily', 'refresh-music-artists', 'refresh-music-tracks',
  'refresh-music-albums', 'refresh-music-patterns', 'refresh-music-details');

DROP MATERIALIZED VIEW
  public.mv_music_totals, public.mv_music_artist_totals, public.mv_music_track_totals,
  public.mv_music_album_totals, public.mv_music_daily_counts, public.mv_music_hour_counts,
  public.mv_music_weekday_counts, public.mv_music_artist_daily, public.mv_music_album_daily,
  public.mv_music_track_daily, public.mv_music_album_track_totals;
