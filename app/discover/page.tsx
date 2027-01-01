import { Suspense } from "react";
import Link from "next/link";
import { RefreshCw } from "lucide-react";

import { Artwork, PageHeader, Surface } from "@/components/ui";
import { getNewArtists } from "@/lib/new-artists";
import { isNewYear } from "@/lib/periods";
import type { RecommendationTrack } from "@/lib/recommendation-ranking";
import { getRecommendations, type Seed } from "@/lib/recommendations";
import styles from "./discover.module.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Discover" };

const spotify = (kind: "artist" | "track", id: string) => ({
  href: `https://open.spotify.com/${kind}/${id}`, target: "_blank", rel: "noreferrer",
});
const names = (list: string[]) => list.length > 1 ? `${list.slice(0, -1).join(", ")} and ${list.at(-1)}` : list[0];

async function NewArtists({ seeds, refresh }: { seeds: Seed[]; refresh: number }) {
  const { artists, unavailable } = await getNewArtists(seeds, refresh);
  if (!artists.length) return <p className={styles.note}>{unavailable ? "Similar artists can’t be reached right now. Try again in a few minutes." : "You already know everyone close to these favourites. Try the other period."}</p>;
  return <ul className={styles.artists}>{artists.map((artist) => <li key={artist.id}>
    <Artwork kind="artist" size={64} src={artist.imageUrl} />
    <div>
      <a className={styles.name} {...spotify("artist", artist.id)}>{artist.name}</a>
      <p>Close to {names(artist.because.slice(0, 2))}</p>
      {artist.track ? <p>Start with <a {...spotify("track", artist.track.id)}>{artist.track.name}</a></p> : null}
    </div>
  </li>)}</ul>;
}

function Songs({ tracks }: { tracks: RecommendationTrack[] }) {
  return <div className={`entity-list ${styles.songs}`}>{tracks.map((track) => <a className="entity-row" key={track.id} {...spotify("track", track.id)}>
    <Artwork size={40} src={track.imageUrl} />
    <span className="entity-copy"><strong>{track.name}</strong><small>{track.artist}</small></span>
  </a>)}</div>;
}

export default async function DiscoverPage({ searchParams }: { searchParams: Promise<{ period?: string; refresh?: string }> }) {
  const params = await searchParams;
  const period = params.period === "year" ? "year" : "30d";
  const data = await getRecommendations(period, params.refresh);
  const fresh = data.picks.filter((track) => !track.familiar), familiar = data.picks.filter((track) => track.familiar);

  return <div className="page-stack">
    <PageHeader icon="discover" windowTitle="Discover" title="Your next favourite is out there."
      description={data.seeds.length ? `Based on ${names(data.seeds.slice(0, 5).map((seed) => seed.name))}.` : undefined}>
      <div className={styles.toolbar}>
        <nav className="segmented" aria-label="Recommendation listening period">
          <Link href="/discover?period=30d" prefetch={false} aria-current={period === "30d" ? "page" : undefined}>Last 30 days</Link>
          <Link href="/discover?period=year" prefetch={false} aria-current={period === "year" ? "page" : undefined}>{isNewYear() ? "Last 12 months" : "This year"}</Link>
        </nav>
        <Link className="button" href={`/discover?period=${period}&refresh=${(data.refresh + 1) % 51}`} prefetch={false}><RefreshCw size={16} /> Refresh picks</Link>
      </div>
    </PageHeader>
    {!data.seeds.length ? <Surface icon="discover" title="Your next chapter starts with a listen"><p>Once your listening is synced for this period, your recommendations will appear here.</p></Surface> : <>
      <Surface icon="artist" title="Artists you haven’t heard yet">
        <Suspense fallback={<p className={styles.note} role="status">Looking around your favourites…</p>} key={`${period}-${data.refresh}`}>
          <NewArtists refresh={data.refresh} seeds={data.seeds} />
        </Suspense>
      </Surface>
      <Surface detail="Never played, from the artists you play most" icon="track" title="New songs from your favourites">
        {fresh.length ? <Songs tracks={fresh} /> : <p className={styles.note}>{data.unavailable ? "Spotify’s catalogue can’t be reached right now. Try again in a few minutes." : "Nothing new here. Try the other period or refresh your picks."}</p>}
      </Surface>
      {familiar.length ? <Surface detail="Played three times at most, over a month ago" icon="clock" title="Worth another listen"><Songs tracks={familiar} /></Surface> : null}
    </>}
  </div>;
}
