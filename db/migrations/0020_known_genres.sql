-- Spotify's catalogue now answers with an empty genre list even for major
-- artists, so new plays can no longer be enriched from it. Keep what is already
-- known per artist and apply it to every new play by that artist.
CREATE TABLE public.music_artist_genres (
  artist_id  text PRIMARY KEY,
  genres     text[] NOT NULL CHECK (cardinality(genres) > 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.music_artist_genres ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.music_artist_genres FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.music_artist_genres TO music_web_reader;
CREATE POLICY music_artist_genres_read ON public.music_artist_genres
  FOR SELECT TO music_web_reader USING (true);

INSERT INTO public.music_artist_genres (artist_id, genres)
SELECT DISTINCT ON (artist_id) artist_id, artist_genres FROM public.scrobbles
WHERE artist_id IS NOT NULL AND cardinality(artist_genres) > 0
ORDER BY artist_id, played_at DESC;

UPDATE public.scrobbles s SET artist_genres = known.genres
FROM public.music_artist_genres known
WHERE known.artist_id = s.artist_id AND coalesce(cardinality(s.artist_genres), 0) = 0;

CREATE FUNCTION public.music_apply_known_genres() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  NEW.artist_genres := coalesce(
    (SELECT genres FROM public.music_artist_genres WHERE artist_id = NEW.artist_id), NEW.artist_genres);
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.music_apply_known_genres() FROM PUBLIC, anon, authenticated, music_web_reader;
-- Also covers imported plays, whose artist ID is only filled in later.
CREATE TRIGGER music_known_genres BEFORE INSERT OR UPDATE OF artist_id, artist_genres ON public.scrobbles
  FOR EACH ROW WHEN (NEW.artist_id IS NOT NULL AND coalesce(cardinality(NEW.artist_genres), 0) = 0)
  EXECUTE FUNCTION public.music_apply_known_genres();

-- A worker killed mid-run never records an ending. Close such rows so the sync
-- history does not show them as running forever; the lease expires in minutes.
CREATE OR REPLACE FUNCTION public.music_cleanup_edge_logs() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
  UPDATE public.music_sync_runs SET status='failed',finished_at=started_at,error_code='Abandoned'
    WHERE status='running' AND started_at < now()-interval '1 hour';
  DELETE FROM public.music_sync_runs
    WHERE source='supabase_edge' AND finished_at < now()-interval '14 days';
  DELETE FROM cron.job_run_details WHERE end_time < now()-interval '14 days'
    AND jobid IN (SELECT jobid FROM cron.job WHERE jobname IN (
      'spotify-sync','spotify-sync-recovery','spotify-sync-log-retention'));
END $$;
