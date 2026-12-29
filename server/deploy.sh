#!/bin/bash
# Send the committed code to the own server, rebuild what changed and check it.
# Usage: SERVER_SSH="ssh -i KEY root@HOST" server/deploy.sh
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
[ -z "$(git status --porcelain --untracked-files=no)" ] || { echo "Commit your changes first."; exit 1; }
: "${SERVER_SSH:?Set SERVER_SSH, for example: ssh -i KEY root@HOST}"
REV=$(git rev-parse --short HEAD)
git archive HEAD | $SERVER_SSH "set -e; cd /opt/muzik; rm -rf app.new; mkdir app.new; tar -x -C app.new"
$SERVER_SSH "REV=$REV bash -s" <<'REMOTE'
set -euo pipefail
cd /opt/muzik
# </dev/null keeps docker from swallowing the rest of this script.
# Build from the new code first; the running site is untouched if that fails.
cp app.new/server/compose.yml compose.new.yml
sed -i 's#context: ./app,#context: ./app.new,#' compose.new.yml
docker compose -f compose.new.yml --profile tools build -q </dev/null
rm -rf app.old; [ ! -d app ] || mv app app.old
mv app.new app; rm compose.new.yml
cp app/server/compose.yml compose.yml
install -m 700 app/server/backup.sh app/server/restore-test.sh .
install -m 644 app/server/muzik.cron /etc/cron.d/muzik
docker compose run --rm ingest python ingest/migrate.py </dev/null | grep -v '^skip'
docker compose up -d </dev/null
for i in $(seq 40); do
  s=$(docker inspect -f '{{.State.Health.Status}}' muzik-web muzik-tracker muzik-db | sort -u)
  [ "$s" = healthy ] && break; sleep 3
done
docker ps --filter name=muzik- --format '{{.Names}}: {{.Status}}'
[ "$s" = healthy ] || { echo "Not healthy yet"; exit 1; }
echo "$REV" > deployed; docker image prune -f --filter label=com.docker.compose.project=muzik >/dev/null
echo "Deployed $REV"
REMOTE
