# Listening

A private, server-rendered view of a Spotify listening archive. A small tracker collects
new plays, Python scripts import Spotify's own exports, and a Next.js site shows it all.
Everything runs on one own server, in Docker, next to its PostgreSQL database.

## Architecture

- `server/` holds the whole set-up: Compose file, images, publishing, backups and restore.
  Start with [server/README.md](server/README.md).
- `server/tracker/` is the tracker, a Deno process that never sleeps. It looks at the
  player and reads Spotify's recently-played list (see [Tracker](#tracker)).
- `ingest/import_history.py` backfills a Spotify "Extended Streaming History" export.
- `db/migrations/` owns the database schema, permissions, indexes and live analytics views.
  `ingest/migrate.py` applies them, forward-only and checksummed.
- `app/`, `components/` and `lib/` contain the Next.js site.

The site signs in to the database as `music_web_app`, which can read the archive and write
only what the site needs. The tracker, imports and migrations use `music_owner`.

### Two sources, one timeline

The export timestamps a stream to the second; the API includes milliseconds.
The tracker (`server/tracker/storage.ts`) and the importer (`ingest/storage.py`) both match
the same track within three seconds, under one shared advisory transaction lock. The second source enriches
the existing row with metadata and actual export listening duration.

Migration `0013` replaces timestamp-only uniqueness with `(played_at, spotify_id)`.
Different tracks in an offline batch can share a timestamp and must survive.

`python3 ingest/audit.py` reconciles a local export and currently available API
history, writing a gitignored `TRACKER_AUDIT.json`. Any unmatched eligible entry is reported
as missing; sharing another track's timestamp is diagnostic, not an excuse to
ignore a missing play. Multiple export entries inside the same three-second
identity window can match one database row, so this is not a one-to-one count.

## Local development

```bash
npm install
npm run dev
```

`npm run dev` is for active development. For normal daily use, run the stable production server without HMR:

```bash
npm run preview
```

Then open `http://127.0.0.1:3000`.

The database has no public port, so open the tunnel described in
[server/README.md](server/README.md#work-on-the-site-from-this-computer) first. The values
to put in `.env` are listed in `.env.example`.

Access is a sign-in form at `/login` that sets an HMAC-signed, `httpOnly` cookie;
`middleware.ts` verifies the signature, the username and the token age on every request, so
a stored token stops working after 30 days even if the cookie survives. Failed sign-ins are
rate limited to 10 attempts per 15 minutes per address. On the server a missing
`SITE_PASSWORD` closes the site; on this computer it opens it without a sign-in.

## Publishing

Commit, then run `server/deploy.sh`. It builds, applies new migrations and waits until every
container is healthy. Pushing to GitHub publishes nothing. The steps, and how to import a
Spotify export, are in [server/README.md](server/README.md).

Artwork is served straight from Spotify's CDN (`images.unoptimized` in `next.config.ts`),
so the server does not download and resize a large archive of covers.

## Tracker

- Every 15 seconds it looks at the player. This catches songs that were skipped after more
  than 30 seconds, which Spotify's list can leave out. Private sessions are never kept.
- Every 2 minutes it reads the recently-played list.
- At start and once a day it reads that list as far back as it goes.

New plays arrive with their artwork, track duration, catalogue IDs and every credited artist.
A renewed Spotify token is kept in the tracker's own volume. Every sync is recorded in
`music_sync_runs` with a sanitized error code, and those records are deleted after 14 days.
Listening history is never deleted.

### Reading the recently-played list

- Each page is `limit=50`. This is a page limit, not 50 new database
  rows per run. Existing plays are reconciled instead of counted twice.
- Start from the latest available page without an `after` filter. Comparing only
  against the latest recorded timestamp can miss offline plays uploaded later
  with older playback timestamps.
- Follow Spotify's `before` cursor. Normal runs stop after two pages overlap the
  database watermark; all runs stop at the lookback boundary, an empty or stalled
  page, or 20 pages. The page cap limits requests, not guaranteed recoverable history.
- The daily deep sync ignores the watermark shortcut. It uses the same bounded lookback and cannot restore history Spotify withholds.
- Use Extended Streaming History imports for older gaps and measured listening
  duration. The Web API supplies track length, not actual time listened or complete
  skip/privacy flags; the player check adds a measured length only for songs it saw end early.

Spotify's response includes a `before` cursor and `next` URL, but live validation
for this account currently returns an empty second page after the newest 50
plays. The tracker follows the cursor and will use additional pages whenever
Spotify exposes them, but it cannot recover history the Web API withholds. The
Extended Streaming History export remains the authoritative fallback for those
older offline plays.

`tracker.py` is the older Python version of this list reader. It is kept because
`ingest/audit.py` and `metadata_backfill.py` use parts of it; it is not run on a schedule.
Its optional settings are in `.env.example`.

### Metadata

Nothing fetches extra metadata on a schedule. When old plays need it, open the tunnel, set
`DB_URI` and run `python3 metadata_backfill.py` or `python3 ingest/track_artists.py` by hand.
The first copies known metadata between plays of the same track before asking Spotify.
Genre and mood labels are approximate metadata, not audio analysis.

## Verification

```bash
npm run lint
npm run typecheck
npm run build
python3 -m py_compile tracker.py metadata_backfill.py token_al.py ingest/*.py
(cd server/tracker && deno check main.ts && deno test --allow-env)
```

The web tests cover token expiry, tampering, username mismatch, future-dated
tokens and the shared calendar-range helper:

```bash
npm test
python3 -m unittest discover -s tests
```

The tracker's database test is skipped unless `MUSIC_TEST_DATABASE=1` and `WEB_DB_URI` point
it at a database. It writes only temporary tables.

GitHub Actions is switched off for this repository, so run the checks here before publishing.
`.github/workflows/ci.yml` holds the same checks and works again if Actions is switched on.

`GET /api/health` reports a measured database round-trip and whether the tracker and the
backup are current. Signed-in requests also receive the last successful tracker run, last
recorded play and archive total. A reachable database is not evidence that ingestion still
works, so the tracker is reported separately: the answer drops to `207` when the last
successful run is over 10 minutes old or the last backup is over 30 hours old. With
`?strict=1` it is `503` instead, for uptime monitors. The last play is deliberately not used
as a health signal: a quiet listening day is not a broken tracker.

The same signals are shown to a person at `/sync`, together with the last 20 tracker runs.

## Backup and restore

The server backs the database up every night, on its own disk and on Google Drive. Restore
steps and the restore test are in [server/README.md](server/README.md#backups).

## Archive features

- **Wrapped** (`/wrapped`): an estimated yearly recap, opening on the current year, separate from
  free calendar ranges. See the artist-credit and Wrapped methodology below.
- **Discover** (`/discover`): new-to-archive recommendations based on the last
  30 days or this year, with a small underplayed familiar mix and refreshable picks.
  Catalogue reads use existing client credentials, cache for six hours, have
  five-second timeouts and respect rate-limit backoff. On an outage only
  honestly labelled familiar archive picks are shown.
- Monthly notes are stored in Postgres. Existing library saved filters remain
  available; `/` or Cmd/Ctrl+K opens search outside text inputs.
- Playlist export previews the selection before creating a private Spotify playlist.
  To enable it, register `https://YOUR_HOST/api/spotify/callback` in the Spotify
  app dashboard. The server already sets the matching `SPOTIFY_WEB_REDIRECT_URI`. Then use Connect Spotify once to grant playlist permission.
  Tracker credentials alone do not grant playlist-write permission.
- Actual listening minutes use export `ms_played`; track duration is stored
  separately and is never presented as measured listening time.

### Wrapped stories and deeper insights

Wrapped includes a compact album-cover collage, archive-year picker, artist podium,
and three side-by-side top-ten lists. Free date selection remains in the archive.

Insights adds 30/90/365-day windows for streaks, artists first seen in the archive,
repeat-play share, top-five artist concentration, six-hour listening windows,
busiest day and measured export minutes. These metrics use the same Istanbul
calendar boundaries. The existing charts below retain their explicitly labelled
lifetime/calendar ranges. A streak is consecutive recorded days inside the
selected window; discovery means first seen in this archive, not necessarily
first ever heard by the listener.

### Artist credits and Wrapped estimates

Every page reads the same `music_read` model: Overview, Wrapped, Library,
Search, Insights and artist details. Artist counts and sorting give the first
catalogue artist 1, other credited artists 0.35. Round only on display and label
all counts “plays”. Listening/track totals count each event once; artist totals
overlap. Missing credits fall back to the recorded artist. Spotify publishes
primary > secondary/featured but no coefficients or billing roles. Catalogue
position is an estimate; matching 2023–2025 top-five lists is not proof of its formula.

Known streams of 30 seconds or less and private sessions are excluded globally;
unknown API duration remains eligible. Extended History imports reconcile duration
and skipped plays at export timestamps. Raw records stay untouched. Plays marked `excluded` (previews from Spotify's Mix
feature and quick restarts) are also left out; see [server/README.md](server/README.md).
`ranking=wrapped` is date-range context only, not a different metric. Live views
avoid duplicating materialized storage and independently stale snapshots.
Analytics reads are uncached; only recommendation catalogue data is cached.
Songs group by `song_key` (migration `0019`): the same title and the same credited
artists are one song across singles, albums and soundtracks. Remixes, live versions
and edits stay separate. Albums group by Spotify ID. Song counts always count
each eligible event once, including on artist pages and in artist filters.

Wrapped 2026 uses the dates Spotify published, 1 January–15 November. Earlier years
use 12 November, an estimate of its "mid-November" cutoff. Taste Profile exclusions and historical billing roles are
unavailable. Album lists still show eligible recorded plays, since Spotify's
album scoring formula is not public.

Read-only parity/reference check (local credentials and screenshots stay private):

```sh
NODE_ENV=production node --env-file=.env scripts/test-wrapped.cjs
NODE_ENV=production node --env-file=.env scripts/test-listening.cjs
TEST_SPOTIFY_CATALOG=1 NODE_ENV=production node --env-file=.env scripts/test-recommendations.cjs
```
