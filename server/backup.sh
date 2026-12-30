#!/bin/bash
# Nightly database backup: 7 copies here, 30 on Google Drive (gdrive:muzik-yedek).
# Every copy is read back before it counts. Restore steps are in README.md.
set -euo pipefail
umask 077
exec 9>/run/muzik-backup.lock; flock -n 9 || { echo "already running"; exit 1; }
DIR=/opt/muzik/backups DEST=gdrive:muzik-yedek NAME=muzik-$(date +%Y%m%d-%H%M%S).dump
trap 'rm -f "$DIR/$NAME.part"' EXIT
mkdir -p "$DIR"
docker exec muzik-db pg_dump -U postgres -Fc muzik > "$DIR/$NAME.part"
# Reading all of it to nowhere proves the file is whole.
docker exec -i muzik-db pg_restore -f /dev/null < "$DIR/$NAME.part"
mv "$DIR/$NAME.part" "$DIR/$NAME"
rclone copyto "$DIR/$NAME" "$DEST/$NAME"
[ "$(rclone lsf --format s "$DEST/$NAME")" = "$(stat -c %s "$DIR/$NAME")" ] || { echo "UPLOAD SIZE MISMATCH"; exit 1; }
find "$DIR" -name 'muzik-????????-??????.dump' | sort -r | tail -n +8 | xargs -r rm --
rclone lsf --files-only --include 'muzik-????????-??????.dump' "$DEST" | sort -r | tail -n +31 |
  while read -r old; do rclone deletefile "$DEST/$old"; done
# The site warns when this gets old.
docker exec -i muzik-db psql -q -v ON_ERROR_STOP=1 -U postgres -d muzik -v bytes="$(stat -c %s "$DIR/$NAME")" <<'SQL'
INSERT INTO public.music_backup_status(finished_at,bytes) VALUES(now(),:bytes)
ON CONFLICT(singleton) DO UPDATE SET finished_at=excluded.finished_at,bytes=excluded.bytes;
SQL
echo "$(date -Is) OK $NAME $(stat -c %s "$DIR/$NAME") bytes"
