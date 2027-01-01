import { Fragment } from "react";
import Link from "next/link";
import { ArrowUpRight, Search } from "lucide-react";
import type { Metadata } from "next";

import { Artwork, EmptyState, EntityList, PageHeader, SectionHeader, Surface } from "@/components/ui";
import { searchEntities, type EntityItem } from "@/lib/data";
import { entityHref, formatNumber, formatPlays } from "@/lib/format";
import { getHomePeriodData } from "@/lib/home-features";

import styles from "./search.module.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Search" };

function CompactRepeatList({
  items,
  kind,
}: {
  items: EntityItem[];
  kind: "artist" | "track";
}) {
  return (
    <div className={styles.compactList}>
      {items.map((item) => (
        <Link
          className={styles.compactRow}
          href={entityHref(kind, item.name, item.id)}
          key={`${item.id ?? item.name}-${item.secondary ?? ""}`}
        >
          <Artwork kind={kind} size={36} src={item.imageUrl} />
          <span className={styles.compactCopy}>
            <strong>{item.name}</strong>
            {item.secondary ? <small>{item.secondary}</small> : null}
          </span>
          <span className={styles.compactCount}>{formatPlays(item.plays)}</span>
        </Link>
      ))}
    </div>
  );
}

export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q = "" } = await searchParams;
  const query = q.slice(0, 100);
  const trimmedQuery = query.trim();

  if (!trimmedQuery) {
    const recentPeriod = await getHomePeriodData("30d", "", "");
    const repeatArtists = recentPeriod.topArtists.slice(0, 8);
    const repeatTracks = recentPeriod.topTracks.slice(0, 8);
    const hasRepeat = repeatArtists.length > 0 || repeatTracks.length > 0;

    return (
      <div className="page-stack">
        <PageHeader icon="search" windowTitle="Search" title="What are you looking for?" description="Search across your complete listening history.">
        <form action="/search" className="search-field search-field-large">
          <Search aria-hidden="true" size={19} strokeWidth={1.5} />
          <label className="sr-only" htmlFor="search-query">Search archive</label>
          <input autoFocus defaultValue={query} id="search-query" name="q" placeholder="Artist, album or track" type="search" />
        <button type="submit">Search</button>
        </form>
        </PageHeader>

        {hasRepeat ? (
          <Surface>
            <SectionHeader title="On repeat lately" detail="Last 30 days" />
            <div className={styles.repeatGrid}>
              {repeatArtists.length > 0 ? (
                <div className={styles.repeatGroup}>
                  <h3 className={styles.groupHeading}>Artists</h3>
                  <CompactRepeatList items={repeatArtists} kind="artist" />
                </div>
              ) : null}
              {repeatTracks.length > 0 ? (
                <div className={styles.repeatGroup}>
                  <h3 className={styles.groupHeading}>Tracks</h3>
                  <CompactRepeatList items={repeatTracks} kind="track" />
                </div>
              ) : null}
            </div>
          </Surface>
        ) : (
          <EmptyState title="Search your archive" detail="Enter an artist, album or track name." />
        )}
      </div>
    );
  }

  const results = await searchEntities(trimmedQuery);
  const firstArtist = results.artists[0];
  const bestMatch = firstArtist && firstArtist.name.trim().toLowerCase() === trimmedQuery.toLowerCase()
    ? firstArtist
    : null;
  const artists = bestMatch ? results.artists.slice(1) : results.artists;
  const hasResults = Boolean(bestMatch) || artists.length + results.albums.length + results.tracks.length > 0;

  const jumpSections = [
    artists.length ? { id: "search-artists", label: "Artists", count: artists.length } : null,
    results.albums.length ? { id: "search-albums", label: "Albums", count: results.albums.length } : null,
    results.tracks.length ? { id: "search-tracks", label: "Tracks", count: results.tracks.length } : null,
  ].filter((section): section is { id: string; label: string; count: number } => section !== null);

  return (
    <div className="page-stack">
      <PageHeader icon="search" windowTitle="Search" title="What are you looking for?" description="Search across your complete listening history.">
      <form action="/search" className="search-field search-field-large">
        <Search aria-hidden="true" size={19} strokeWidth={1.5} />
        <label className="sr-only" htmlFor="search-query">Search archive</label>
        <input autoFocus defaultValue={query} id="search-query" name="q" placeholder="Artist, album or track" type="search" />
      <button type="submit">Search</button>
        </form>
        </PageHeader>

      {!hasResults ? (
        <EmptyState title="No results" detail={`Nothing in your archive matches “${trimmedQuery}”.`} />
      ) : (
        <div className={`search-results ${styles.resultsStack}`}>
          {bestMatch ? (
            <Link className={styles.bestMatch} href={entityHref("artist", bestMatch.name, bestMatch.id)}>
              <Artwork kind="artist" priority size={64} src={bestMatch.imageUrl} />
              <span className={styles.bestMatchCopy}>
                <span className={styles.bestMatchEyebrow}>Best match</span>
                <strong className={styles.bestMatchName}>{bestMatch.name}</strong>
                <span className={styles.bestMatchMeta}>
                  Artist · {formatNumber(bestMatch.plays)} {bestMatch.plays === 1 ? "play" : "plays"}
                </span>
              </span>
              <ArrowUpRight aria-hidden="true" className={styles.bestMatchArrow} size={18} strokeWidth={1.6} />
            </Link>
          ) : null}

          {jumpSections.length > 0 ? (
            <nav aria-label="Jump to result sections" className={styles.jumpNav}>
              {jumpSections.map((section, index) => (
                <Fragment key={section.id}>
                  {index > 0 ? <span aria-hidden="true" className={styles.jumpSep}>·</span> : null}
                  <a className={styles.jumpLink} href={`#${section.id}`}>
                    <span>{section.label}</span>
                    <span className={styles.jumpCount}>{section.count}</span>
                  </a>
                </Fragment>
              ))}
            </nav>
          ) : null}

          {jumpSections.length > 0 ? (
            <div className={styles.resultsGrid}>
              {artists.length ? (
                <div
                  className={`${styles.resultSection} ${results.albums.length === 0 ? styles.fullWidth : ""}`.trim()}
                  id="search-artists"
                >
                  <Surface>
                    <SectionHeader title="Artists" />
                    <EntityList items={artists} kind="artist" />
                  </Surface>
                </div>
              ) : null}
              {results.albums.length ? (
                <div
                  className={`${styles.resultSection} ${artists.length === 0 ? styles.fullWidth : ""}`.trim()}
                  id="search-albums"
                >
                  <Surface>
                    <SectionHeader title="Albums" />
                    <EntityList items={results.albums} kind="album" />
                  </Surface>
                </div>
              ) : null}
              {results.tracks.length ? (
                <div className={`${styles.resultSection} ${styles.fullWidth}`} id="search-tracks">
                  <Surface>
                    <SectionHeader title="Tracks" />
                    <EntityList items={results.tracks} kind="track" />
                  </Surface>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
