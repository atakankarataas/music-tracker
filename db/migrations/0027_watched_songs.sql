-- What the tracker saw of the last songs. Spotify's list also holds a song that
-- was only on screen when the app was closed; this tells how long it really ran.
ALTER TABLE public.music_playback_watch ADD COLUMN recent jsonb NOT NULL DEFAULT '[]';
