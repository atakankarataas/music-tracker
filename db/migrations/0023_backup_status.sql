-- When the own server's nightly backup last succeeded, so the site can say when
-- one is late. Only server/backup.sh writes it.
CREATE TABLE IF NOT EXISTS public.music_backup_status (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  finished_at timestamptz NOT NULL,
  bytes bigint NOT NULL
);
ALTER TABLE public.music_backup_status ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.music_backup_status FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.music_backup_status TO music_web_reader;
DROP POLICY IF EXISTS music_backup_status_read ON public.music_backup_status;
CREATE POLICY music_backup_status_read ON public.music_backup_status
  FOR SELECT TO music_web_reader USING (true);
