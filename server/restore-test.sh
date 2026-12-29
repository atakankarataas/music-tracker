#!/bin/bash
# Restore the newest backup into a throwaway database and compare it with the
# live one. The live database is only read.
set -euo pipefail
FILE=$(ls -1 /opt/muzik/backups/muzik-*.dump | sort | tail -1)
P="docker exec -i muzik-db"
trap '$P psql -U postgres -qc "DROP DATABASE IF EXISTS muzik_restore_test"' EXIT
$P psql -U postgres -qc "DROP DATABASE IF EXISTS muzik_restore_test" -c "CREATE DATABASE muzik_restore_test TEMPLATE template0 LOCALE_PROVIDER icu ICU_LOCALE 'en-US'"
$P pg_restore -U postgres -d muzik_restore_test --exit-on-error < "$FILE"
COUNT="SELECT max(id), count(*), sum(ms_played) FROM public.scrobbles WHERE id <= "
MAX=$($P psql -U postgres -d muzik_restore_test -Atc "SELECT max(id) FROM public.scrobbles")
A=$($P psql -U postgres -d muzik_restore_test -Atc "$COUNT $MAX"); B=$($P psql -U postgres -d muzik -Atc "$COUNT $MAX")
$P psql -U postgres -d muzik_restore_test -Atc "SELECT 'views work, counted plays: '||count(*) FROM music_read.scrobbles"
[ "$A" = "$B" ] || { echo "DIFFERENT: backup $A, live $B"; exit 1; }
echo "OK $(basename "$FILE") matches: $A"
