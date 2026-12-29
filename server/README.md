# The own server

Everything runs from `/opt/muzik` as one Compose project, `muzik`:

| Container | What it does |
|---|---|
| `muzik-db` | PostgreSQL 17. No port is open to the host or the internet. |
| `muzik-tracker` | Looks at the player every 15 s and reads Spotify's list every 2 min. |
| `muzik-web` | The site. Only the shared Caddy (`/opt/stack`) can reach it. |
| `muzik-ingest` | Runs on demand, for migrations and exports. |

Secrets are in `/opt/muzik/.env` (root only). They are not in git or in the backups.
The address is one block in `/opt/stack/config/caddy/Caddyfile`. Edit that file in
place: it is mounted on its own, so a replaced file is not seen by Caddy.

## Publish a change

Commit first, then:

```bash
SERVER_SSH="ssh -i KEY root@HOST" server/deploy.sh
```

It builds before it touches the running site, applies new migrations, and waits
until all three containers are healthy.

**Go back:** check out the older commit and deploy it. Migrations are not undone.

## Import a Spotify export

Copy the `Streaming_History_Audio_*.json` files to `/opt/muzik/export`, then on the server:

```bash
/opt/muzik/backup.sh
```

```bash
cd /opt/muzik && docker compose run --rm ingest python ingest/import_history.py /export
```

Exact rows replace the tracker's estimates. Estimates the export does not confirm
are removed only when every file was imported. Running it twice changes nothing.

## Backups

`/etc/cron.d/muzik` runs `backup.sh` at 03:50 UTC. It keeps 7 copies in
`/opt/muzik/backups` and 30 in `gdrive:muzik-yedek`; the log is
`/var/log/muzik-backup.log`. Nothing sends an alert when a backup fails.

`/opt/muzik/restore-test.sh` restores the newest copy into a throwaway database and
compares it with the live one.

**Restore over the live database** (this replaces it; keep the broken one until the
new one is checked):

```bash
cd /opt/muzik && docker compose stop web tracker
docker exec muzik-db psql -U postgres -c "ALTER DATABASE muzik RENAME TO muzik_broken"
docker exec muzik-db psql -U postgres -c "CREATE DATABASE muzik TEMPLATE template0 LOCALE_PROVIDER icu ICU_LOCALE 'en-US'"
docker exec muzik-db psql -U postgres -c "GRANT CREATE ON DATABASE muzik TO music_owner"
docker exec -i muzik-db pg_restore -U postgres -d muzik --exit-on-error < backups/FILE.dump
docker compose start web tracker
```

**On a new server:** create `/opt/muzik/.env`, start `db`, run `server/roles.sql`
(it needs the psql variables `owner_password` and `web_password`), restore as above,
then deploy.

## Look at it

```bash
docker logs --tail 50 muzik-tracker
```

`/api/health?strict=1` answers 200 only when the database answers and the tracker is current.
