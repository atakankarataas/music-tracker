import assert from "node:assert/strict";
import postgres from "npm:postgres@3.4.9";
import type { Sql } from "npm:postgres@3.4.9";
import {
  type HistoryItem,
  prepare,
} from "./core.ts";
import { storeBatch, storeLook } from "./storage.ts";

Deno.test({
  name: "SQL reconciliation, replay and export privacy/duration preservation",
  ignore: Deno.env.get("MUSIC_TEST_DATABASE") !== "1",
  fn: async () => {
    const sql = postgres(Deno.env.get("WEB_DB_URI")!, {
      ssl: Deno.env.get("WEB_DB_URI")!.includes("sslmode=disable") ? false : "require",
      prepare: false,
      max: 1,
      connect_timeout: 15,
    });
    try {
      await sql.begin(async (tx) => {
        await tx`CREATE TEMP TABLE scrobbles(id bigserial PRIMARY KEY,track_name text,artist_name text,album_name text,
      played_at timestamptz,spotify_id text,image_url text,album_id text,artist_id text,duration_ms integer,
      ms_played integer,incognito_mode boolean,skipped boolean,offline boolean,ingest_sources text[] DEFAULT '{}',excluded text,
      UNIQUE NULLS NOT DISTINCT(played_at,spotify_id)) ON COMMIT DROP`;
        await tx`CREATE TEMP TABLE music_track_artists(spotify_id text,position smallint,artist_id text,artist_name text,
      is_featured boolean,fetched_at timestamptz DEFAULT now(),PRIMARY KEY(spotify_id,position)) ON COMMIT DROP`;
        await tx`CREATE TEMP TABLE music_playback_watch(singleton boolean PRIMARY KEY,looked_at timestamptz,session jsonb,recent jsonb NOT NULL DEFAULT '[]') ON COMMIT DROP`;
        const scoped = new Proxy(
          function (strings: TemplateStringsArray, ...values: unknown[]) {
            const safe = strings.map((s) =>
              s.replaceAll("public.scrobbles", "pg_temp.scrobbles").replaceAll(
                "public.music_playback_watch",
                "pg_temp.music_playback_watch",
              ).replaceAll(
                "public.music_track_artists",
                "pg_temp.music_track_artists",
              )
            );
            return tx(
              Object.assign(safe, {
                raw: safe,
              }) as unknown as TemplateStringsArray,
              ...values as never[],
            );
          },
          {
            get(_target, key) {
              if (key === "begin") {
                return (callback: (value: Sql) => Promise<number>) =>
                  callback(scoped as unknown as Sql);
              }
              const value = Reflect.get(tx, key);
              return typeof value === "function" ? value.bind(tx) : value;
            },
          },
        ) as unknown as Sql;
        const sample = (id: string, at: string): HistoryItem => ({
          played_at: at,
          track: {
            id,
            name: "Song",
            artists: [{ id: "a", name: "Lead" }, { id: "b", name: "Guest" }],
            album: { id: "album", name: "Album" },
            duration_ms: 200000,
          },
        });
        const initial = prepare([
          sample("one", "2026-01-01T00:00:00Z"),
          sample("two", "2026-01-01T00:00:00Z"),
        ]);
        assert.equal(
          await storeBatch(scoped, initial.plays, initial.credits),
          2,
        );
        assert.equal(
          await storeBatch(scoped, initial.plays, initial.credits),
          0,
        );
        await tx`UPDATE pg_temp.scrobbles SET ms_played=45678,incognito_mode=true,skipped=true,offline=true,ingest_sources=ARRAY['export'] WHERE spotify_id='one'`;
        const replay = prepare([sample("one", "2026-01-01T00:00:00.514Z")]);
        assert.equal(await storeBatch(scoped, replay.plays, replay.credits), 0);
        const [row] =
          await tx`SELECT ms_played,incognito_mode,skipped,offline,ingest_sources FROM pg_temp.scrobbles WHERE spotify_id='one'`;
        assert.equal(row.ms_played, 45678);
        assert.ok(row.incognito_mode && row.skipped && row.offline);
        assert.deepEqual([...row.ingest_sources].sort(), ["api", "export"]);
        assert.equal(
          (await tx`SELECT * FROM pg_temp.music_track_artists WHERE spotify_id='one'`)
            .length,
          2,
        );
        const changed = prepare([{
          ...sample("one", "2026-01-01T00:01:00Z"),
          track: {
            ...sample("one", "2026-01-01T00:01:00Z").track,
            artists: [{ id: "a", name: "Lead" }],
          },
        }]);
        assert.equal(
          await storeBatch(scoped, changed.plays, changed.credits),
          1,
        );
        assert.equal(
          (await tx`SELECT * FROM pg_temp.music_track_artists WHERE spotify_id='one'`)
            .length,
          1,
        );

        const start = Date.parse("2026-02-01T00:00:00Z");
        const look = (id: string, second: number, progress: number) =>
          storeLook(scoped, {
            is_playing: true,
            currently_playing_type: "track",
            progress_ms: progress * 1000,
            item: sample(id, "").track,
          }, start + second * 1000);
        assert.equal(await look("skip", 30, 30), 0);
        assert.equal(await look("skip", 60, 60), 0);
        assert.equal(await look("next", 90, 10), 1);
        // A repeated or late look changes nothing.
        assert.equal(await look("skip", 90, 90), 0);
        const [seen] =
          await tx`SELECT ms_played,skipped,ingest_sources,played_at FROM pg_temp.scrobbles WHERE spotify_id='skip'`;
        assert.equal(seen.ms_played, 80_000);
        assert.deepEqual([...seen.ingest_sources], ["observed"]);
        assert.equal(new Date(seen.played_at).getTime(), start + 80_000);
        const late = prepare([sample("skip", "2026-02-01T00:01:28Z")]);
        assert.equal(await storeBatch(scoped, late.plays, late.credits), 0);
        assert.equal(await storeBatch(scoped, late.plays, late.credits), 0);
        const rows =
          await tx`SELECT ms_played,skipped,ingest_sources FROM pg_temp.scrobbles WHERE spotify_id='skip'`;
        assert.equal(rows.length, 1);
        assert.equal(rows[0].ms_played, null);
        assert.deepEqual([...rows[0].ingest_sources].sort(), [
          "api",
          "observed",
        ]);
        // Spotify already reported this one, so watching must not repeat it.
        const known = prepare([sample("known", "2026-02-01T00:11:20Z")]);
        assert.equal(await storeBatch(scoped, known.plays, known.credits), 1);
        await look("known", 630, 30);
        await look("known", 660, 60);
        assert.equal(await look("next", 690, 10), 0);

        // Paused at 0:141, gone from the player, finished an hour later: one
        // play, whichever of the two is heard of first.
        const looks = async (id: string, minute: number) => {
          const second = minute * 60;
          await look(id, second + 30, 30);
          await look(id, second + 141, 141);
          await storeLook(scoped, null, start + (second + 160) * 1000);
        };
        const ended = (id: string, minute: number) =>
          prepare([
            sample(id, new Date(start + minute * 60_000).toISOString()),
          ]);
        const saved = async (id: string) =>
          (await tx`SELECT ms_played,ingest_sources FROM pg_temp.scrobbles WHERE spotify_id=${id} ORDER BY played_at`);
        await looks("paused", 100);
        assert.equal(await look("next", 165 * 60, 5), 1);
        const finish = ended("paused", 160);
        assert.equal(await storeBatch(scoped, finish.plays, finish.credits), 0);
        assert.equal((await saved("paused")).length, 1);
        assert.equal((await saved("paused"))[0].ms_played, null);
        await looks("paused2", 200);
        const early = ended("paused2", 260);
        assert.equal(await storeBatch(scoped, early.plays, early.credits), 1);
        assert.equal(await look("next", 265 * 60, 5), 0);
        // Another song in between, or a skip that was seen, makes it a new play.
        await looks("between", 300);
        assert.equal(await look("next", 365 * 60, 5), 1);
        const mixed = prepare([
          {
            played_at: new Date(start + 320 * 60_000).toISOString(),
            track: { ...sample("filler", "").track, name: "Another song" },
          },
          sample("between", new Date(start + 360 * 60_000).toISOString()),
        ]);
        assert.equal(await storeBatch(scoped, mixed.plays, mixed.credits), 2);
        assert.equal((await saved("between")).length, 2);
        await look("skipped", 400 * 60 + 30, 30);
        await look("skipped", 400 * 60 + 60, 60);
        assert.equal(await look("next", 400 * 60 + 75, 10), 1);
        const again = ended("skipped", 430);
        assert.equal(await storeBatch(scoped, again.plays, again.credits), 1);
        assert.equal((await saved("skipped")).length, 2);

        // On screen for five seconds when the app was closed: kept, not counted.
        const named = (id: string) => ({ ...sample(id, "").track, name: id });
        const see = (id: string, second: number, progress: number, on = true) =>
          storeLook(scoped, {
            is_playing: on,
            currently_playing_type: "track",
            progress_ms: progress * 1000,
            item: named(id),
          }, start + (500 * 60 + second) * 1000);
        await see("whole", 0, 199);
        await see("closed", 15, 5);
        await see("closed", 30, 6, false);
        await storeLook(scoped, null, start + (500 * 60 + 45) * 1000);
        const list = prepare([["whole", 500.1], ["closed", 520]].map((
          [id, minute],
        ) => ({
          played_at: new Date(start + Number(minute) * 60_000).toISOString(),
          track: named(String(id)),
        })));
        assert.equal(await storeBatch(scoped, list.plays, list.credits), 2);
        assert.equal((await saved("closed"))[0].ms_played, 6000);
        assert.equal((await saved("whole"))[0].ms_played, null);

        // Restarts within 30 seconds are kept but marked, also across syncs and
        // when the earlier one arrives last. Other songs are left alone.
        for (
          const batch of [
            [["mix", "00:20"], ["mix", "00:40"], ["mix", "01:10"]],
            [["mix", "01:30"], ["other", "01:35"], ["mix", "00:00"]],
          ]
        ) {
          const { plays, credits } = prepare(
            batch.map(([id, at]) => sample(id, `2026-03-01T00:${at}Z`)),
          );
          assert.equal(await storeBatch(scoped, plays, credits), 3);
          assert.equal(await storeBatch(scoped, plays, credits), 0);
        }
        const marks =
          await tx`SELECT excluded FROM pg_temp.scrobbles WHERE spotify_id IN ('mix','other') ORDER BY played_at`;
        assert.deepEqual(marks.map((mark) => mark.excluded), [
          null,
          "restarted",
          "restarted",
          null,
          "restarted",
          null,
        ]);
      });
    } finally {
      await sql.end();
    }
  },
});
