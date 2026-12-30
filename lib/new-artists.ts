import "server-only";
import { createHash } from "node:crypto";
import { unstable_cache } from "next/cache";

import { sql } from "@/lib/db";
import { artistKey, rankNewArtists, type ArtistCandidate, type RelatedArtists } from "@/lib/recommendation-ranking";
import type { Seed } from "@/lib/recommendations";
import { catalog, type CatalogTrack } from "@/lib/spotify-catalog";

export type NewArtist = {
  id: string;
  name: string;
  imageUrl: string | null;
  because: string[];
  track: { id: string; name: string } | null;
};

const WEEK = 7 * 86_400;

async function deezer<T>(path: string): Promise<T[]> {
  const response = await fetch(`https://api.deezer.com/${path}`, { signal: AbortSignal.timeout(5000), cache: "no-store" });
  const body = await response.json() as { data?: T[]; error?: unknown };
  // Deezer reports its limits inside a normal answer.
  if (!response.ok || body.error || !body.data) throw new Error("Similar artists unavailable");
  return body.data;
}

/** Spotify no longer shares similar artists, so Deezer's open catalogue is
 * asked instead. It receives an artist's name and nothing about the listener. */
const similarArtists = unstable_cache(async (name: string): Promise<string[]> => {
  const matches = await deezer<{ id: number; name: string; nb_fan: number }>(`search/artist?${new URLSearchParams({ q: name, limit: "10" })}`);
  const match = matches.filter((artist) => artistKey(artist.name) === artistKey(name)).sort((a, b) => b.nb_fan - a.nb_fan)[0];
  if (!match) return [];
  return (await deezer<{ name: string }>(`artist/${match.id}/related?limit=40`)).map((artist) => artist.name);
}, ["similar-artists-v1"], { revalidate: WEEK });

/** The same artist on Spotify, with a song to start from. */
const spotifyArtist = unstable_cache(async (name: string): Promise<Omit<NewArtist, "because"> | null> => {
  const found = await catalog(`search?${new URLSearchParams({ q: name, type: "artist", limit: "5" })}`) as
    { artists?: { items?: { id: string; name: string; images?: { url: string; width: number }[] }[] } };
  const match = found.artists?.items?.find((artist) => artistKey(artist.name) === artistKey(name));
  if (!match) return null;
  const top = await catalog(`artists/${encodeURIComponent(match.id)}/top-tracks?market=TR`).catch(() => null) as { tracks?: CatalogTrack[] } | null;
  const track = top?.tracks?.find((item) => item.artists[0]?.id === match.id) ?? top?.tracks?.[0];
  const images = [...(match.images ?? [])].sort((a, b) => a.width - b.width);
  return {
    id: match.id,
    name: match.name,
    imageUrl: (images.find((image) => image.width >= 128) ?? images.at(-1))?.url ?? null,
    track: track ? { id: track.id, name: track.name } : null,
  };
}, ["new-artist-v1"], { revalidate: WEEK });

export async function getNewArtists(seeds: Seed[], refresh: number, limit = 12): Promise<{ artists: NewArtist[]; unavailable: boolean }> {
  if (!seeds.length) return { artists: [], unavailable: false };
  const [answers, known] = await Promise.all([
    Promise.allSettled(seeds.map((seed) => similarArtists(seed.name))),
    // Short and private plays count here too: the artist is not new then.
    sql<{ name: string; id: string | null }[]>`
      SELECT artist_name AS name, artist_id AS id FROM public.scrobbles GROUP BY 1, 2
      UNION SELECT artist_name, artist_id FROM public.music_track_artists`,
  ]);
  const related: RelatedArtists[] = answers.flatMap((answer, index) => answer.status === "fulfilled" ? [{ seed: seeds[index].name, names: answer.value }] : []);
  const day = new Date().toISOString().slice(0, 10);
  const ranked = rankNewArtists(related, new Set(known.map((artist) => artistKey(artist.name))),
    (key) => createHash("sha256").update(`${day}|${refresh}|${key}`).digest().readUInt32BE(0) / 0xffffffff);
  const knownIds = new Set(known.map((artist) => artist.id));

  const artists: NewArtist[] = [];
  let failures = 0;
  // Small groups keep the number of questions to Spotify low.
  for (let start = 0; start < Math.min(ranked.length, limit * 3) && artists.length < limit && failures < 6; start += 6) {
    const group: ArtistCandidate[] = ranked.slice(start, start + 6);
    const found = await Promise.allSettled(group.map((candidate) => spotifyArtist(candidate.name)));
    found.forEach((result, index) => {
      if (result.status === "rejected") failures++;
      else if (result.value && !knownIds.has(result.value.id)) artists.push({ ...result.value, because: group[index].because });
    });
  }
  return { artists: artists.slice(0, limit), unavailable: !artists.length && (failures > 0 || !related.length) };
}
