-- The site no longer creates Spotify playlists. The old rows stay.
REVOKE ALL ON public.music_playlist_exports FROM music_web_reader;
