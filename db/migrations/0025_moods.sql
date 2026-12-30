-- The old tracker labelled moods in Python; the one on the own server never
-- did, so the label stopped in October 2026. The database now works it out from
-- the song's name and its artist's genres, for new plays and for old ones.
CREATE FUNCTION public.music_mood(track text, genres text[]) RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path = pg_catalog AS $$
  SELECT CASE
    WHEN t ~ '\m(sad|sadness|emo|melanchol|blues|heartbreak|lonely|slowcore|darkwave|arabesk|ballad)' THEN 'Melancholy'
    WHEN g ~ '\m(ambient|lo-fi|dream pop|shoegaze|trip hop|downtempo|chill|bedroom pop|acoustic|folk|indie folk|sleep)'
      OR t ~ '\m(chill|lofi|sleep|dream)' THEN 'Chill'
    WHEN g ~ '\m(trap|drill|phonk|metal|metalcore|punk|hardcore|edm|dubstep|techno|big room|nu metal|rap rock|hard rock|rage|gangsta rap)' THEN 'High Energy'
    WHEN g ~ '\m(dance|disco|funk|electropop|synth-pop|eurodance|k-pop|pop rock|reggaeton)' OR g ~ 'house\M'
      OR t ~ '\m(party|dance|club|disco)' THEN 'Upbeat'
    WHEN g ~ '\m(r&b|soul|jazz|bossa)' OR t ~ '\m(love|romance|aşk|sev)' THEN 'Warm'
    WHEN g ~ '\mrock' THEN 'High Energy'
    -- Nothing matched; the site leaves these out instead of guessing.
    ELSE 'Mixed' END
  FROM (SELECT lower(coalesce(track,'') || ' ' || coalesce(array_to_string(genres,' '),'')) AS t,
    lower(coalesce(array_to_string(genres,' '),'')) AS g) words
$$;

CREATE OR REPLACE FUNCTION public.music_apply_known_genres() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF NEW.artist_id IS NOT NULL AND coalesce(cardinality(NEW.artist_genres), 0) = 0 THEN
    NEW.artist_genres := coalesce(
      (SELECT genres FROM public.music_artist_genres WHERE artist_id = NEW.artist_id), NEW.artist_genres);
  END IF;
  NEW.mood_label := public.music_mood(NEW.track_name, NEW.artist_genres);
  RETURN NEW;
END $$;
DROP TRIGGER music_known_genres ON public.scrobbles;
CREATE TRIGGER music_known_genres BEFORE INSERT OR UPDATE OF artist_id, artist_genres, track_name ON public.scrobbles
  FOR EACH ROW EXECUTE FUNCTION public.music_apply_known_genres();

UPDATE public.scrobbles SET mood_label = public.music_mood(track_name, artist_genres)
WHERE mood_label IS DISTINCT FROM public.music_mood(track_name, artist_genres);
