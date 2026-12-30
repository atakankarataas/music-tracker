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
  const fresh = (listened: number): Session => ({
    track: kept,
    seenAt: now,
    progress,
    playing,
    listened,
  });
  const sinceLook = lastLook === null ? Infinity : Math.max(0, now - lastLook);
  const started = Math.min(progress, sinceLook);

  if (previous?.track.id !== track.id) {
    return {
      session: fresh(started),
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
  ) return { session: fresh(started), skipped: null };
  // Jumping around within a song cannot add more than the time that passed.
  const heard = Math.min(moved >= 0 ? moved : progress, elapsed);
  return {
    session: fresh(Math.min(previous!.listened + heard, duration)),
    skipped: null,
  };
}
