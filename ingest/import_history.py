"""Import/reconcile Extended Streaming History without duplicating tracker plays."""
import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

import psycopg2
from ingest.migrate import load_local_env
from ingest.storage import drop_unconfirmed, measure_short, parse_time, store_plays


def export_play(item):
    if not isinstance(item, dict):
        return None
    if not item.get('master_metadata_track_name') or not item.get('master_metadata_album_artist_name') or not item.get('ts'):
        return None
    ms = item.get('ms_played')
    if not isinstance(ms, int) or ms < 30000:
        return None
    uri = item.get('spotify_track_uri') or ''
    return dict(track_name=item['master_metadata_track_name'], artist_name=item['master_metadata_album_artist_name'],
                album_name=item.get('master_metadata_album_album_name'), played_at=item['ts'],
                spotify_id=uri.split(':')[-1] if uri.startswith('spotify:track:') else None,
                ms_played=ms, skipped=item.get('skipped'), offline=item.get('offline'),
                incognito_mode=item.get('incognito_mode'), source='export')


def short_play(item):
    """A play too short to count. It is only used to measure rows that already exist."""
    if not isinstance(item, dict) or not item.get('ts'):
        return None
    ms, uri = item.get('ms_played'), item.get('spotify_track_uri') or ''
    if type(ms) is not int or not 0 <= ms < 30000 or not uri.startswith('spotify:track:'):
        return None
    return dict(played_at=item['ts'], spotify_id=uri.split(':')[-1], ms_played=ms)


def main():
    import os
    load_local_env()
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory', nargs='?', type=Path, default=ROOT / 'Spotify Extended Streaming History')
    args = parser.parse_args()
    # macOS may add hidden "._" companions when files are copied.
    files = sorted(path for path in args.directory.expanduser().glob('*.json') if not path.name.startswith('.'))
    if not files:
        parser.error('No JSON history files found')
    conn = psycopg2.connect(os.environ['DB_URI'], connect_timeout=15)
    inserted = 0
    failed = []
    covered = []
    try:
        for path in files:
            try:
                data = json.loads(path.read_text())
                if not isinstance(data, list):
                    continue
                plays = [play for item in data if (play := export_play(item))]
                with conn.cursor() as cur:
                    count = store_plays(cur, plays)
                    short = measure_short(cur, [play for item in data if (play := short_play(item))])
                conn.commit()
                inserted += count
                covered += [parse_time(play['played_at']) for play in plays]
                print(f'{path.name}: {len(plays)} reconciled, {count} inserted, {short} too short to count')
            except Exception as exc:
                conn.rollback()
                failed.append(path.name)
                print(f'{path.name}: failed ({type(exc).__name__}); rolled back')
        # Only a fully imported export can say that a play did not happen.
        if covered and not failed:
            with conn.cursor() as cur:
                dropped = drop_unconfirmed(cur, min(covered), max(covered))
            conn.commit()
            print(f'Observed plays the export does not confirm: {dropped} removed')
    finally:
        conn.close()
    print(f'Inserted: {inserted}; failed files: {len(failed)}')
    if failed:
        raise SystemExit(1)


if __name__ == '__main__':
    main()
