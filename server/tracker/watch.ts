import type { SpotifyTrack } from "./core.ts";

/** Spotify's recently-played list leaves out skipped songs. Looking at the
 * player regularly shows them, as long as each look moves this state on. */
export type Session = {
  track: SpotifyTrack;
  /** When this song was last seen, and where it was. */
  seenAt: number;
  progress: number;
  playing: boolean;
  /** Listening that was actually witnessed, never more than really happened. */
  listened: number;
  /** The player went blank after the last look, so the song may have gone on
   * where nobody was looking. */
  lost?: boolean;
  /** When this round of the song began, as far as the player told. */
  startedAt: number;
  /** First seen further in than the time since the last look explains, so
   * some of it may have been heard where nobody was looking. */
  partial?: boolean;
};
/** What is remembered of a song after the player moved on. */
export type Watched = {
  id: string;
  name: string;
  artist: string;
  duration: number | null;
  startedAt: number;
  seenAt: number;
  progress: number;
  playing: boolean;
  listened: number;
  partial: boolean;
};
export type Player = {
  is_playing?: boolean;
  progress_ms?: number | null;
  currently_playing_type?: string;
  item?: SpotifyTrack | null;
  device?: { is_private_session?: boolean };
};
export type Skipped = {
  track: SpotifyTrack;
  playedAt: number;
  msPlayed: number;
  /** Paused and then lost from sight: it may still have been finished later. */
  unseen: boolean;
};

export const MIN_PLAY = 30_000;
/** Beyond this, what happened between two looks is unknown. */
const FRESH = 90_000;
/** Ending this close to the end counts as finished; Spotify reports those. */
const FINISHED = 5_000;
/** Spotify's times and ours may differ by this much. */
const CLOCK = 3_000;
/** Anything nearer to the 30 seconds than the clocks can tell keeps counting. */
const SURELY_SHORT = MIN_PLAY - CLOCK;
const REMEMBERED = 40;

export function watched({ track, ...seen }: Session): Watched {
  return {
    id: track.id ?? "",
    name: track.name ?? "",
    artist: track.artists?.[0]?.name ?? "",
    duration: track.duration_ms ?? null,
    startedAt: seen.startedAt,
    seenAt: seen.seenAt,
    progress: seen.progress,
    playing: seen.playing,
    listened: seen.listened,
    partial: seen.partial === true,
  };
}

/** Keep a song once the player has moved on to another one or another round. */
export function remember(
  recent: Watched[],
  before: Session | null,
  after: Session | null,
): Watched[] {
  // A session saved by an older version has no start and cannot be judged.
  if (!before || before.startedAt === undefined) return recent;
  if (
    before.track.id === after?.track.id && before.startedAt === after?.startedAt
  ) return recent;
  return [...recent, watched(before)].slice(-REMEMBERED);
}

/** Spotify also lists a song that was merely on screen when the app was closed.
 * Returns how long it ran if that was certainly too short to count, else null. */
export function tooShort(
  play: { id: string | null; name: string; artist: string; playedAt: number },
  seen: Watched[],
): number | null {
  const end = play.playedAt;
  const same = (one: Watched) =>
    one.id === play.id ||
    (one.name === play.name && one.artist === play.artist);
  const begun = seen.filter((one) => one.startedAt <= end + CLOCK)
    .sort((a, b) => a.startedAt - b.startedAt);
  const ranOut = begun.some((one) =>
    same(one) && one.playing && one.seenAt <= end + CLOCK &&
    one.progress + Math.max(0, end - one.seenAt) >=
      (one.duration ?? Infinity) - FINISHED
  );
  if (ranOut) return null;
  const last = begun.at(-1);
  if (!last) return null;
  if (same(last)) {
    if (last.partial) return null;
    // Still playing at the last look: it may have gone on until the end.
    const tail = last.playing ? Math.max(0, end - last.seenAt) : 0;
    const most = Math.round(last.listened + tail);
    return most <= SURELY_SHORT ? most : null;
  }
  // Never seen: another song was still playing moments before this one ended.
  // If that song went on afterwards, the two clocks disagree and nothing is sure.
  const since = end - last.seenAt;
  return last.playing && since >= 0 && since <= SURELY_SHORT ? since : null;
}

function finish(session: Session, end: number): Skipped | null {
  const gap = Math.max(0, end - session.seenAt);
  const tail = session.playing && gap <= FRESH ? gap : 0;
  const duration = session.track.duration_ms ?? Infinity;
  if (session.progress + tail >= duration - FINISHED) return null;
  // The unseen tail refines the length but can never make a play count.
  if (session.listened <= MIN_PLAY) return null;
  return {
    track: session.track,
    playedAt: Math.round(session.seenAt + tail),
    msPlayed: Math.round(Math.min(session.listened + tail, duration)),
    unseen: session.lost === true,
  };
}

export function observe(
  previous: Session | null,
  lastLook: number | null,
  player: Player | null,
  now: number,
): { session: Session | null; skipped: Skipped | null } {
  // A private session must leave no trace, including the song it began in.
  if (player?.device?.is_private_session) {
    return { session: null, skipped: null };
  }
  const track = player?.item;
  const kind = player?.currently_playing_type;
  if (!player || (!track && kind !== "ad" && kind !== "episode")) {
    // Nothing is loaded. The same song may still be resumed later.
    return { session: previous && { ...previous, lost: true }, skipped: null };
  }
  if (!track?.id || kind !== "track") {
    return {
      session: null,
      skipped: previous && finish(previous, previous.seenAt),
    };
  }
  // The player's answer also lists every market; keep only what gets saved.
  const kept: SpotifyTrack = {
    id: track.id,
    name: track.name,
    duration_ms: track.duration_ms,
    artists: track.artists?.map(({ id, name }) => ({ id, name })),
    album: track.album && {
      id: track.album.id,
      name: track.album.name,
      images: track.album.images?.map(({ url }) => ({ url })),
    },
  };
  const progress = Math.max(0, player.progress_ms ?? 0);
  const playing = player.is_playing === true;
  const sinceLook = lastLook === null ? Infinity : Math.max(0, now - lastLook);
  const started = Math.min(progress, sinceLook);
  const begin = (): Session => ({
    track: kept,
    seenAt: now,
    progress,
    playing,
    listened: started,
    startedAt: now - started,
    partial: lastLook === null || progress > sinceLook + CLOCK,
  });

  if (previous?.track.id !== track.id) {
    return {
      session: begin(),
      skipped: previous &&
        finish(previous, Math.max(previous.seenAt, now - progress)),
    };
  }
  const elapsed = Math.max(0, now - previous!.seenAt);
  const moved = progress - previous!.progress;
  const duration = track.duration_ms ?? Infinity;
  // On repeat: the first round ran to its end, so Spotify reports it itself.
  if (
    moved < 0 && previous!.playing && progress <= elapsed &&
    previous!.progress + elapsed - progress >= duration - FINISHED
  ) return { session: begin(), skipped: null };
  // Jumping around within a song cannot add more than the time that passed.
  const heard = Math.min(moved >= 0 ? moved : progress, elapsed);
  return {
    session: {
      track: kept,
      seenAt: now,
      progress,
      playing,
      listened: Math.min(previous!.listened + heard, duration),
      startedAt: previous!.startedAt,
      partial: previous!.partial,
    },
    skipped: null,
  };
}
