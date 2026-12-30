"""Opt-in PostgreSQL reconciliation test. All fixture writes are rolled back."""
import os
import unittest
import uuid
import psycopg2
from ingest.storage import drop_unconfirmed, measure_short, store_plays


@unittest.skipUnless(os.environ.get('MUSIC_TEST_DATABASE') == '1', 'opt-in database test')
class StorageDatabaseTests(unittest.TestCase):
    def test_shared_timestamps_and_cross_source_replay(self):
        conn = psycopg2.connect(os.environ['DB_URI'], connect_timeout=15)
        prefix = 'test-' + uuid.uuid4().hex
        def play(track, timestamp, source, **extra):
            return dict(track_name=prefix+track, artist_name=prefix, album_name=prefix,
                        spotify_id=prefix+track, played_at=timestamp, source=source, **extra)
        try:
            with conn.cursor() as cur:
                batch = [play(key, '1901-01-01T00:00:00Z', 'export', ms_played=45000, incognito_mode=True)
                         for key in ('a', 'b')]
                self.assertEqual(store_plays(cur, batch), 2)
                self.assertEqual(store_plays(cur, batch), 0)
                self.assertEqual(store_plays(cur, [play('a', '1901-01-01T00:00:00.514Z', 'tracker')]), 0)
                cur.execute('SELECT ms_played,ingest_sources,incognito_mode FROM scrobbles WHERE spotify_id=%s', (prefix+'a',))
                duration, sources, private = cur.fetchone()
                self.assertTrue(private)
                self.assertEqual(duration, 45000)
                self.assertEqual(set(sources), {'export', 'tracker'})
                self.assertEqual(store_plays(cur, [play('c', '1901-01-01T00:01:00.514Z', 'tracker')]), 1)
                self.assertEqual(store_plays(cur, [play('c', '1901-01-01T00:01:00Z', 'export', ms_played=60000)]), 0)
                # Observed plays are completed by the export, then unconfirmed ones go.
                self.assertEqual(store_plays(cur, [
                    play('d', '1901-01-01T00:10:20Z', 'observed', ms_played=80000, skipped=True),
                    play('e', '1901-01-01T00:20:00Z', 'observed', ms_played=80000, skipped=True)]), 2)
                exact = [play('d', '1901-01-01T00:10:00Z', 'export', ms_played=61000, skipped=True)]
                self.assertEqual(store_plays(cur, exact), 0)
                self.assertEqual(store_plays(cur, exact), 0)
                cur.execute("""SELECT ms_played,skipped,to_char(played_at AT TIME ZONE 'UTC','HH24:MI:SS'),ingest_sources
                    FROM scrobbles WHERE spotify_id=%s""", (prefix+'d',))
                (row,) = cur.fetchall()
                self.assertEqual(row[:3], (61000, True, '00:10:00'))
                self.assertEqual(set(row[3]), {'observed', 'export'})
                # Paused, lost from sight (no "skipped") and finished an hour later: one play.
                # Seen being skipped, or with another song in between: two plays.
                self.assertEqual(store_plays(cur, [
                    play('p', '1900-01-01T00:00:00Z', 'observed', ms_played=141000),
                    play('q', '1900-01-02T00:00:00Z', 'observed', ms_played=141000, skipped=True),
                    play('r', '1900-01-03T00:00:00Z', 'observed', ms_played=141000)]), 3)
                self.assertEqual(store_plays(cur, [
                    play('p', '1900-01-01T01:00:00Z', 'export', ms_played=239000),
                    play('q', '1900-01-02T01:00:00Z', 'export', ms_played=239000),
                    play('x', '1900-01-03T00:30:00Z', 'export', ms_played=90000),
                    play('r', '1900-01-03T01:00:00Z', 'export', ms_played=239000)]), 3)
                cur.execute("DELETE FROM scrobbles WHERE artist_name=%s AND played_at<'1900-06-01'", (prefix,))
                # A play Spotify listed but that lasted seconds is measured, once, and kept.
                self.assertEqual(store_plays(cur, [play('f', '1901-01-01T00:30:01Z', 'api')]), 1)
                short = [dict(spotify_id=prefix+key, played_at='1901-01-01T00:30:00Z', ms_played=8000) for key in ('f', 'a')]
                self.assertEqual(measure_short(cur, short), 1)
                self.assertEqual(measure_short(cur, short), 0)
                cur.execute('SELECT ms_played,ingest_sources FROM scrobbles WHERE spotify_id=%s', (prefix+'f',))
                duration, sources = cur.fetchone()
                self.assertEqual((duration, set(sources)), (8000, {'api', 'export'}))
                self.assertEqual(drop_unconfirmed(cur, '1901-01-01T00:00:00Z', '1901-01-01T01:00:00Z'), 1)
                cur.execute('SELECT count(*) FROM scrobbles WHERE artist_name=%s', (prefix,))
                self.assertEqual(cur.fetchone()[0], 5)
        finally:
            conn.rollback()
            conn.close()
