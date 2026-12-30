import Link from "next/link";
import { ArrowDownRight, ArrowUpRight, CalendarRange } from "lucide-react";

import { LineChart } from "@/components/charts";
import { Artwork, EntityList, RecentList, SectionHeader, SegmentedControl, Surface } from "@/components/ui";
import { formatDate, formatNumber } from "@/lib/format";
import { getHomePeriodData, parseHomePeriod, type HomePeriod } from "@/lib/home-features";
import { getLegacyHomeFeatures } from "@/lib/legacy-features";

import { SyncStatus } from "@/components/sync-status";
import { DateRangeForm } from "@/components/date-range-form";
import { HomeTops } from "@/components/home-tops";
import { calendarRange, PERIOD_DAYS } from "@/lib/periods";

import styles from "./home.module.css";

export const dynamic = "force-dynamic";

const periodOptions: Array<{ value: HomePeriod; label: string }> = [
  { value: "7d", label: "7 days" },
  { value: "30d", label: "30 days" },
  { value: "90d", label: "90 days" },
  { value: "180d", label: "6 months" },
  { value: "365d", label: "1 year" },
  { value: "all", label: "All time" },
];

function periodHref(period: HomePeriod) {
  return `/?period=${period}`;
}

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  let period = parseHomePeriod(typeof params.period === "string" ? params.period : undefined);
  const start = typeof params.start === "string" ? params.start : "";
  const end = typeof params.end === "string" ? params.end : "";
  const validation = calendarRange(period, start, end);
  period = validation.period;
  const [range, legacy] = await Promise.all([
    getHomePeriodData(period, start, end),
    // The heatmap and genre panels live on Insights, so ask for little of them.
    getLegacyHomeFeatures({ anniversaryLimit: 5, heatmapDays: 7, tagLimit: 1 }),
  ]);

  const rangeLabel = period === "wrapped" ? "Wrapped so far" : period === "all"
    ? "All time"
    : period === "custom"
      ? `${formatDate(range.start)} – ${formatDate(range.end)}`
      : periodOptions.find((item) => item.value === period)?.label ?? "Selected range";
  const comparison = legacy.monthComparison;
  const comparisonUp = comparison.delta >= 0;
  const heroLabel = period in PERIOD_DAYS ? `Last ${rangeLabel}` : rangeLabel;
  const libraryHref = (mode: "artists" | "albums" | "tracks") => {
    const query = new URLSearchParams({ mode, period: period === "wrapped" ? "custom" : period });
    if (period === "custom" || period === "wrapped") {
      query.set("start", range.start);
      query.set("end", range.end);
    }
    return `/library?${query}`;
  };

  const change = comparison.percentageChange;

  return (
    <div className="page-stack">
      <header className={styles.intro}>
        <div>
          <h1>Music, over time.</h1>
          <p>{range.archiveFirstPlay ? `${formatNumber(range.archiveTotalPlays)} plays since ${formatDate(range.archiveFirstPlay)}` : "Your listening history"}</p>
        </div>
        <SyncStatus />
      </header>

      <div className={styles.filters}>
        <SegmentedControl
          active={period}
          items={periodOptions.map((item) => ({ ...item, href: periodHref(item.value) }))}
        />
        {/* Keyed so a new range closes the panel again after navigation. */}
        <details className={styles.customDates} key={`${period}-${range.start}-${range.end}`} open={Boolean(validation.error)}>
          <summary data-active={period === "custom" || undefined}>
            <CalendarRange aria-hidden="true" size={15} />
            {period === "custom" ? rangeLabel : "Custom dates"}
          </summary>
          <div>
            <DateRangeForm className={styles.customRange} start={period === "custom" ? range.start : ""} end={period === "custom" ? range.end : ""} />
            {validation.error && <p role="alert">{validation.error}</p>}
          </div>
        </details>
      </div>

      <Surface className={styles.hero}>
        {/* The period's top artist, blurred, gives each range its own colour. */}
        {range.topArtists[0]?.imageUrl ? <div aria-hidden="true" className={styles.backdrop}><Artwork kind="album" size={48} src={range.topArtists[0].imageUrl} /></div> : null}
        <div className={styles.heroCopy} data-hero>
          <h2>{heroLabel}</h2>
          <p><strong>{formatNumber(range.totalPlays)}</strong> {range.totalPlays === 1 ? "play" : "plays"}</p>
          <span>{formatNumber(range.artists)} artists · {formatNumber(range.tracks)} tracks</span>
          {/* This month says nothing about a range picked from the past. */}
          {period === "custom" ? null : (
            <small>
              {comparisonUp ? <ArrowUpRight aria-hidden="true" size={15} /> : <ArrowDownRight aria-hidden="true" size={15} />}
              <span>
                {comparison.currentLabel} so far: {formatNumber(comparison.current)}
                {change === null ? "" : `, ${change === 0 ? "level with" : `${Math.abs(change)}% ${comparisonUp ? "above" : "below"}`} the same days in ${comparison.previousLabel}`}
              </span>
            </small>
          )}
        </div>
        {range.activity.length ? <LineChart data={range.activity} /> : <p className={styles.muted}>No plays in this range.</p>}
      </Surface>

      <HomeTops
        panels={[
          {
            key: "artists", label: "Artists", content: (
              <Surface>
                <SectionHeader title="Top artists" href={libraryHref("artists")} />
                <EntityList items={range.topArtists} kind="artist" itemHref={item => `${libraryHref("tracks")}&filter_type=artist&filter_value=${encodeURIComponent(item.name)}`} />
              </Surface>
            ),
          },
          {
            key: "albums", label: "Albums", content: (
              <Surface>
                <SectionHeader title="Top albums" href={libraryHref("albums")} />
                <EntityList items={range.topAlbums.slice(0, 5)} kind="album" />
              </Surface>
            ),
          },
          {
            key: "tracks", label: "Tracks", content: (
              <Surface>
                <SectionHeader title="Top tracks" href={libraryHref("tracks")} />
                <EntityList items={range.topTracks.slice(0, 5)} kind="track" />
              </Surface>
            ),
          },
        ]}
      />

      <div className={legacy.onThisDay.length ? "split-grid" : undefined}>
        <Surface>
          <SectionHeader title="Recently played" />
          <RecentList items={range.recent.slice(0, 5)} />
        </Surface>
        {legacy.onThisDay.length ? (
          <Surface>
            <SectionHeader title="On this day in earlier years" />
            <div className="entity-list">
              {legacy.onThisDay.map((play) => (
                <Link className="entity-row" href={play.href} key={play.playedAt}>
                  <Artwork src={play.imageUrl} />
                  <span className="entity-copy"><strong>{play.trackName}</strong><small>{play.artistName}</small></span>
                  <span className="play-count">{play.yearsAgo} {play.yearsAgo === 1 ? "year" : "years"} ago</span>
                </Link>
              ))}
            </div>
          </Surface>
        ) : null}
      </div>
    </div>
  );
}
