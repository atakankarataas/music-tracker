import assert from "node:assert/strict";
import { observe, type Player, type Session, type Skipped } from "./watch.ts";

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
