-- One song, however many Spotify IDs it was released under.
--
-- Singles, albums and soundtracks give the same recording separate IDs, so
-- 0018's grouping by spotify_id split a song's plays between rows. Two IDs are
-- the same song when their titles match, ignoring only labels that describe the
-- release (guest credits, "Remastered 2011", "From <film>"), AND every credited
-- artist matches. The second condition matters: "bad guy" and "bad guy (with
-- Justin Bieber)" are different recordings, while "rockstar" and "rockstar
-- (feat. 21 Savage)" credit the same people. Remixes, live and acoustic
-- versions, edits and sped-up versions keep their label and stay separate.
--
-- Plain PostgreSQL only: nothing here depends on Supabase.

CREATE FUNCTION public.music_song_title(title text) RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path = pg_catalog AS $$
  SELECT coalesce(nullif(btrim(regexp_replace(regexp_replace(regexp_replace(regexp_replace(
    lower(btrim(title)),
    '\s*[(\[](feat|ft|featuring|with)\.?\s[^)\]]*[)\]]', '', 'g'),
    '\s*[-–(\[]\s*(\d{4}\s*-?\s*)?(digital(ly)?\s+)?remaster(ed)?(\s+\d{4})?(\s+version)?\s*[)\]]?$', ''),
    '\s*( [-–] |[(\[])\s*(music\s+)?from\s(?!.*\m(live|remix|acoustic|session|sessions|demo)\M).*$', ''),
    '\s+', ' ', 'g')), ''), lower(btrim(title)))
$$;

-- Keys are hashes and IDs, never shown or sorted for people. The "C" collation
-- makes grouping 150k plays by them three times faster than language rules do.
CREATE TABLE public.music_songs (
  spotify_id text PRIMARY KEY,
  song_key   text COLLATE "C" NOT NULL
);
CREATE INDEX idx_music_songs_key ON public.music_songs (song_key);
ALTER TABLE public.music_songs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.music_songs FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.music_songs TO music_web_reader;
CREATE POLICY music_songs_read ON public.music_songs
  FOR SELECT TO music_web_reader USING (true);

-- A track without artist credits gets no row and keeps standing on its own ID.
CREATE FUNCTION public.music_refresh_songs(ids text[]) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  INSERT INTO public.music_songs AS existing (spotify_id, song_key)
  SELECT wanted.id, md5(public.music_song_title(latest.track_name) || chr(31) || credits.names)
  FROM (SELECT DISTINCT unnest(ids) AS id) wanted
  CROSS JOIN LATERAL (
    SELECT track_name FROM public.scrobbles
    WHERE spotify_id = wanted.id ORDER BY played_at DESC, id DESC LIMIT 1
  ) latest
  CROSS JOIN LATERAL (
    SELECT string_agg(name, chr(31) ORDER BY name) AS names FROM (
      SELECT DISTINCT lower(btrim(artist_name)) AS name
      FROM public.music_track_artists WHERE spotify_id = wanted.id
    ) distinct_names
  ) credits
  WHERE credits.names IS NOT NULL
  ON CONFLICT (spotify_id) DO UPDATE SET song_key = excluded.song_key
  WHERE existing.song_key <> excluded.song_key
$$;

-- Both trackers store the plays first and the credits second, so credits
-- arriving is the moment a new track can be identified.
CREATE FUNCTION public.music_songs_from_credits() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM public.music_refresh_songs(ARRAY(SELECT DISTINCT spotify_id FROM changed));
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.music_refresh_songs(text[]) FROM PUBLIC, anon, authenticated, music_web_reader;
REVOKE ALL ON FUNCTION public.music_songs_from_credits() FROM PUBLIC, anon, authenticated, music_web_reader;
REVOKE ALL ON FUNCTION public.music_song_title(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.music_song_title(text) TO music_web_reader;

CREATE TRIGGER music_songs_credit_insert AFTER INSERT ON public.music_track_artists
  REFERENCING NEW TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION public.music_songs_from_credits();
CREATE TRIGGER music_songs_credit_update AFTER UPDATE ON public.music_track_artists
  REFERENCING NEW TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION public.music_songs_from_credits();

SELECT public.music_refresh_songs(ARRAY(SELECT DISTINCT spotify_id FROM public.music_track_artists));
ANALYZE public.music_songs;

-- song_key is appended last, which CREATE OR REPLACE VIEW permits. Queries that
-- do not read it pay nothing: the join is on a primary key and gets removed.
CREATE OR REPLACE VIEW music_read.scrobbles WITH (security_invoker=true) AS
SELECT s.*, 1.0::numeric AS play_weight,
  coalesce(song.song_key, s.spotify_id, md5(s.track_name||chr(31)||s.artist_name)) COLLATE "C" AS song_key
FROM public.scrobbles s LEFT JOIN public.music_songs song ON song.spotify_id = s.spotify_id
WHERE (s.ms_played IS NULL OR s.ms_played > 30000) AND s.incognito_mode IS NOT TRUE;

DO $artist_view$
DECLARE columns text;
BEGIN
  SELECT string_agg(CASE column_name
    WHEN 'artist_name' THEN 'coalesce(c.artist_name,s.artist_name) AS artist_name'
    WHEN 'artist_id' THEN 'coalesce(c.artist_id,s.artist_id) AS artist_id'
    WHEN 'play_weight' THEN 'music_read.artist_credit_weight(c.position::smallint) AS play_weight'
    ELSE format('s.%I',column_name) END,', ' ORDER BY ordinal_position)
  INTO columns FROM information_schema.columns
  WHERE table_schema='music_read' AND table_name='scrobbles';
  EXECUTE format('CREATE OR REPLACE VIEW music_read.artist_plays WITH (security_invoker=true) AS
    SELECT %s FROM music_read.scrobbles s LEFT JOIN (
      SELECT spotify_id,artist_id,max(artist_name) AS artist_name,min(position) AS position
      FROM public.music_track_artists GROUP BY spotify_id,artist_id
    ) c ON c.spotify_id=s.spotify_id',columns);
END $artist_view$;

CREATE OR REPLACE VIEW music_read.mv_music_track_totals WITH (security_invoker=true) AS
SELECT song_key COLLATE "default" AS entity_key,
 max(spotify_id) AS spotify_id,max(track_name) AS track_name,max(artist_name) AS artist_name,
 count(*)::bigint AS plays,max(image_url) AS image_url,max(album_id) AS album_id,
 min(played_at) AS first_play,max(played_at) AS last_play
FROM music_read.scrobbles GROUP BY song_key;
CREATE OR REPLACE VIEW music_read.mv_music_track_daily WITH (security_invoker=true) AS
SELECT (played_at AT TIME ZONE 'Europe/Istanbul')::date AS day, song_key COLLATE "default" AS entity_key,
 max(spotify_id) AS spotify_id,max(track_name) AS track_name,max(artist_name) AS artist_name,count(*)::bigint AS plays
FROM music_read.scrobbles GROUP BY 1,song_key;
CREATE OR REPLACE VIEW music_read.mv_music_album_track_totals WITH (security_invoker=true) AS
SELECT coalesce(album_id,md5(album_name||chr(31)||artist_name))||chr(31)||song_key COLLATE "default" AS entity_key,
 max(album_id) AS album_id,max(album_name) AS album_name,max(artist_name) AS artist_name,
 max(spotify_id) AS spotify_id,max(track_name) AS track_name,count(*)::bigint AS plays,max(image_url) AS image_url
FROM music_read.scrobbles WHERE album_name IS NOT NULL
GROUP BY coalesce(album_id,md5(album_name||chr(31)||artist_name)),song_key;
