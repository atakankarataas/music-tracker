import assert from "node:assert/strict";
import {
  observe,
  type Player,
  remember,
  type Session,
  type Skipped,
  tooShort,
  type Watched,
  watched,
} from "./watch.ts";

const song = (id: string, duration_ms = 200_000) => ({
  id,
  name: id,
  duration_ms,
});
const at = (
  id: string,
  seconds: number,
  extra: Partial<Player> = {},
): Player => ({
  is_playing: true,
  currently_playing_type: "track",
  progress_ms: seconds * 1000,
  item: song(id),
  ...extra,
});
/** Feed [second, player] looks and collect the skipped songs. */
function watch(looks: [number, Player | null][]): Skipped[] {
  let session: Session | null = null, last: number | null = 0;
  const found: Skipped[] = [];
  for (const [second, player] of looks) {
    const result = observe(session, last, player, second * 1000);
    session = result.session;
    last = second * 1000;
    if (result.skipped) found.push(result.skipped);
  }
  return found;
}

Deno.test("a skipped song is found with its end and length", () => {
  const [play, ...rest] = watch([[30, at("a", 30)], [60, at("a", 60)], [
    90,
    at("b", 10),
  ]]);
  assert.equal(rest.length, 0);
  assert.equal(play.track.id, "a");
  assert.equal(play.playedAt, 80_000);
  assert.equal(play.msPlayed, 80_000);
});
Deno.test("finished, repeated and too short songs are left alone", () => {
  assert.deepEqual(
    watch([[30, at("a", 30)], [190, at("a", 190)], [210, at("b", 10)]]),
    [],
  );
  assert.deepEqual(
    watch([[30, at("a", 30)], [180, at("a", 180)], [210, at("a", 10)], [
      215,
      at("b", 1),
    ]]),
    [],
  );
  assert.deepEqual(watch([[30, at("a", 25)], [60, at("b", 1)]]), []);
});
Deno.test("jumping ahead does not count as listening", () => {
  assert.deepEqual(
    watch([[10, at("a", 5)], [20, at("a", 150)], [30, at("b", 5)]]),
    [],
  );
  assert.deepEqual(
    watch([[30, at("a", 120, { is_playing: false })], [60, at("b", 5)]]),
    [],
  );
});
Deno.test("a pause keeps the song open and adds nothing", () => {
  const [play] = watch([
    [30, at("a", 30)],
    [60, at("a", 50, { is_playing: false })],
    [90, null],
    [5000, at("a", 50, { is_playing: false })],
    [9000, at("b", 5)],
  ]);
  assert.equal(play.msPlayed, 50_000);
});
Deno.test("a song that left the screen while paused is marked as unfinished business", () => {
  const paused = at("a", 60, { is_playing: false });
  const [lost] = watch([[30, at("a", 30)], [60, paused], [75, null], [
    200,
    at("b", 5),
  ]]);
  assert.equal(lost.unseen, true);
  // Seen again, or never out of sight: the ending was witnessed.
  const [seen] = watch([[30, at("a", 30)], [60, paused], [75, null], [
    90,
    paused,
  ], [105, at("b", 5)]]);
  assert.equal(seen.unseen, false);
});
Deno.test("private listening is never kept", () => {
  assert.deepEqual(
    watch([[30, at("a", 30)], [
      60,
      at("a", 60, { device: { is_private_session: true } }),
    ], [90, at("b", 10)]]),
    [],
  );
});
Deno.test("an advert or podcast closes the song", () => {
  for (const kind of ["ad", "episode"]) {
    const found = watch([[30, at("a", 30)], [60, at("a", 60)], [90, {
      is_playing: true,
      currently_playing_type: kind,
      item: null,
    }]]);
    assert.equal(found.length, 1);
  }
});

/** What tooShort says about a song Spotify lists as ended at this second. */
function judge(looks: [number, Player | null][], id: string, second: number) {
  let session: Session | null = null, last: number | null = 0;
  let recent: Watched[] = [];
  for (const [at, player] of looks) {
    const next: Session | null =
      observe(session, last, player, at * 1000).session;
    recent = remember(recent, session, next);
    session = next;
    last = at * 1000;
  }
  return tooShort(
    { id, name: id, artist: "", playedAt: second * 1000 },
    session ? [...recent, watched(session)] : recent,
  );
}
const paused = { is_playing: false };

Deno.test("a song on screen when the app was closed was too short", () => {
  assert.equal(
    judge([[15, at("a", 15)], [30, at("b", 2, paused)], [45, null]], "b", 900),
    2_000,
  );
  // Never seen, but another song was still playing twelve seconds earlier.
  assert.equal(judge([[15, at("a", 15)], [30, null]], "b", 27), 12_000);
});
Deno.test("plays that may have been long enough keep counting", () => {
  const whole: [number, Player][] = [];
  for (let s = 15; s <= 195; s += 15) whole.push([s, at("a", s)]);
  assert.equal(judge([...whole, [210, at("b", 10)]], "a", 200), null);
  // On repeat: the second round has only just begun.
  assert.equal(judge([...whole, [210, at("a", 10)]], "a", 200), null);
  // Still playing when it left the screen, as on a train without reception.
  assert.equal(judge([[15, at("a", 15)], [30, null]], "a", 200), null);
  // Begun on a device that was not seen.
  assert.equal(
    judge([[15, at("a", 120, paused)], [30, null]], "a", 200),
    null,
  );
  assert.equal(judge([], "a", 200), null);
  assert.equal(judge([[15, at("a", 15)], [30, null]], "b", 300), null);
  // The other song went on afterwards, so the two clocks disagree.
  assert.equal(judge([[15, at("a", 15)], [30, at("a", 30)]], "b", 20), null);
  // Too close to the limit to be sure.
  assert.equal(judge([[15, at("a", 15)], [45, null]], "b", 44), null);
});
