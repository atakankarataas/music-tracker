-- Spotify's recently-played list omits skipped songs. The tracker on the own
-- server also looks at the player; this row remembers the song it saw last.
-- Rows it adds to scrobbles carry ingest_sources = {observed} until Spotify's
-- list or an export reports the same play.
CREATE TABLE public.music_playback_watch (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  looked_at timestamptz,
  session jsonb
);
ALTER TABLE public.music_playback_watch ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.music_playback_watch FROM PUBLIC;

-- Finds the few observed rows on every sync without reading the archive.
CREATE INDEX scrobbles_observed_idx ON public.scrobbles(played_at)
  WHERE ingest_sources=ARRAY['observed'];

ALTER TABLE public.music_sync_runs DROP CONSTRAINT IF EXISTS music_sync_runs_source_check;
ALTER TABLE public.music_sync_runs ADD CONSTRAINT music_sync_runs_source_check
  CHECK (source IN ('github_actions','supabase_edge','server','manual'));
