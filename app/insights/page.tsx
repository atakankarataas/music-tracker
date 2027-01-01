import Link from "next/link";
import { Check, LockKeyhole } from "lucide-react";
import type { Metadata } from "next";

import { ActivityHeatmap, BarChart, LineChart } from "@/components/charts";
import { ClockChart } from "@/components/clock-chart";
import { ErasChart } from "@/components/eras-chart";
import { PageHeader, SectionHeader, StatTile, Surface } from "@/components/ui";
import { XpIcon } from "@/components/xp-icon";
import { getInsightsData } from "@/lib/data";
import { getListeningEras } from "@/lib/listening-eras";
import { getListeningPatterns } from "@/lib/listening-patterns";
import { calendarRange } from "@/lib/periods";
import { formatDate, formatHours, formatNumber, formatPlays, playsWord } from "@/lib/format";
import { getGenreMood, getLegacyInsightsFeatures } from "@/lib/legacy-features";

import styles from "./insights.module.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Insights" };

export default async function InsightsPage({ searchParams }: { searchParams: Promise<{ period?: string }> }) {
  const requested = (await searchParams).period;
  const period = requested === "90d" || requested === "365d" ? requested : "30d";
  const range = calendarRange(period);
  const [data, legacy, patterns, genreMood, eras] = await Promise.all([getInsightsData(), getLegacyInsightsFeatures(), getListeningPatterns(range.start, range.end), getGenreMood(6), getListeningEras()]);
  const percentage = (value: number) => patterns.total ? Math.round(value / patterns.total * 100) : 0;
  const dominant = patterns.dayparts.reduce((a,b) => b.value > a.value ? b : a);
  const repeatShare = percentage(patterns.total - patterns.tracks);
  const peakHour = data.hourly.reduce((best, point) => point.value > best.value ? point : best, data.hourly[0]);
  const peakDay = data.weekdays.reduce((best, point) => point.value > best.value ? point : best, data.weekdays[0]);
  const recentTotal = data.heatmap.reduce((sum, day) => sum + day.value, 0);
  const activeRecentDays = data.heatmap.filter((day) => day.value > 0).length;

  return (
    <div className="page-stack">
      <PageHeader
        icon="insights"
        windowTitle="Insights"
        title="There’s a rhythm to you."
        description="Go beyond your favourites. Find the little habits that make this archive yours."
        action={<span className={styles.lifetimeBadge}>{formatNumber(legacy.totalPlays)} lifetime plays</span>}
      >
        <div className={styles.periodHeader}><p>{formatDate(range.start!)} — {formatDate(range.end)}</p><nav aria-label="Insights period" className="segmented">{(["30d", "90d", "365d"] as const).map(value => <Link key={value} href={`/insights?period=${value}`} aria-current={period === value ? "page" : undefined}>{value === "365d" ? "1 year" : `${value.slice(0,-1)} days`}</Link>)}</nav></div>
      </PageHeader>

        <Surface icon="clock" title="Your listening signature"><div className={styles.patternHero}><div><h2>{patterns.total ? `${dominant.label}. Your kind of quiet.` : "Every habit starts with a song."}</h2><p>{patterns.total ? `${percentage(dominant.value)}% of your plays land in this six-hour window. You spent ${patterns.active_days} days with music in this period.` : "No recorded plays in this period yet. Try a longer window to find your patterns."}</p><Link href="/discover">Find your next old favourite ↗</Link></div><div className={styles.streak}><strong>{patterns.longest_streak}</strong><span>days in a row</span><p>Your longest listening streak inside this period</p></div></div></Surface>
        <Surface icon="library" title="This period in numbers"><div className={styles.factGrid}>
          <article><strong>{formatNumber(patterns.total)}</strong><h3>Recorded plays</h3><p>{formatNumber(patterns.tracks)} different tracks from {formatNumber(patterns.artists)} artists.</p></article>
          <article><strong>{formatNumber(patterns.new_artists)}</strong><h3>Artists new to your archive</h3><p>First recorded here in this period. Your earlier untracked listening is unknown.</p></article>
          <article><strong>{repeatShare}%</strong><h3>Repeat plays</h3><p>Plays beyond each track’s first appearance within this period.</p></article>
          <article><strong>{percentage(patterns.top_five)}%</strong><h3>From just five artists</h3><p>The share of plays belonging to your five most played artists.</p></article>
        </div></Surface>
        <div className="split-grid"><Surface><SectionHeader title="When music finds you" detail="Four chapters of your day · Istanbul time" /><div className={styles.dayparts}>{patterns.dayparts.map((part,i) => <div key={part.label}><div><span>{part.label} <small>{["00–06", "06–12", "12–18", "18–24"][i]}</small></span><strong>{percentage(part.value)}%</strong></div><div className="meter"><i style={{width:`${percentage(part.value)}%`}} /></div></div>)}</div></Surface>
        <Surface><SectionHeader title="Little things, worth remembering" detail="Highlights from your selected period" /><div className={styles.highlights}><article><span>Your biggest day</span><strong>{patterns.peak_day ? formatDate(patterns.peak_day) : "Still to come"}</strong><p>{formatNumber(patterns.peak_plays)} recorded {playsWord(patterns.peak_plays)} in one day.</p></article>{patterns.total ? <article><span>Time with music</span><strong>{patterns.measured_plays < patterns.total ? "About " : ""}{formatHours(patterns.minutes)}</strong><p>{patterns.measured_plays < patterns.total ? `${formatHours(patterns.minutes / patterns.active_days)} on a day with music. ${formatNumber(patterns.total - patterns.measured_plays)} ${patterns.total - patterns.measured_plays === 1 ? "play has no measured time yet and counts" : "plays have no measured time yet and count"} as the whole song.` : "Measured by Spotify, play by play."}</p></article> : null}</div></Surface></div>

      <Surface detail="Everything from here down keeps its own lifetime or labelled calendar range" icon="library" title="Across your archive">
      <div className="stats-grid">
        <StatTile label="Peak hour" value={`${peakHour?.label ?? "—"}:00`} detail={peakHour ? `${formatNumber(peakHour.value)} lifetime plays` : undefined} />
        <StatTile label="Most active day" value={peakDay?.label ?? "—"} />
        <StatTile label="Days with music" value={`${formatNumber(activeRecentDays)} / ${formatNumber(data.heatmap.length)}`} detail={`${formatNumber(recentTotal)} plays in the last ${formatNumber(data.heatmap.length)} days`} />
        <StatTile label="Lifetime listening" value={`~${formatHours(legacy.totalMinutes)}`} detail={`${formatNumber(Math.round(legacy.totalMinutes / 1440))} days of music without a break`} />
      </div>
      </Surface>

      {eras.artists.length ? (
        <Surface>
          <SectionHeader title="Your eras" detail="When your most played artists arrived, peaked and faded · plays per quarter, same scale" />
          <ErasChart {...eras} />
        </Surface>
      ) : null}

      <div className="split-grid">
        <Surface>
          <SectionHeader title="Listening clock" detail="Lifetime plays by local hour" />
          <ClockChart data={data.hourly} />
        </Surface>
        <Surface className={styles.stretch}>
          <SectionHeader title="Week shape" detail="Lifetime plays by weekday" />
          <BarChart data={data.weekdays} />
        </Surface>
      </div>

      <Surface>
        <SectionHeader title="Last twelve months" detail="Monthly listening volume" />
        <LineChart data={data.monthly} />
      </Surface>

      <Surface>
        <SectionHeader title="Recent activity" detail="Twelve months, shown from oldest to newest" />
        <ActivityHeatmap data={data.heatmap} />
      </Surface>

      <div className="split-grid">
        <Surface>
          <SectionHeader
            title="Genres"
            detail={`Most present across the ${formatNumber(genreMood.genrePlays)} plays whose artist has a known genre`}
          />
          {genreMood.genres.length ? (
            <div className={styles.tagRanking}>
              {genreMood.genres.map((genre) => {
                const maximum = genreMood.genres[0]?.count || 1;
                return <div key={genre.name}><span>{genre.name}</span><i className="meter"><b style={{ width: `${(genre.count / maximum) * 100}%` }} /></i><strong>{formatNumber(genre.count)}</strong></div>;
              })}
            </div>
          ) : <p className={styles.muted}>Genre metadata will appear as your tracker enriches artists.</p>}
        </Surface>
        <Surface>
          <SectionHeader
            title="Listening moods"
            detail={`Across ${formatNumber(genreMood.moodPlays)} plays with a clear mood; estimated from song names and genres`}
          />
          {genreMood.moods.length ? (
            <div className={styles.moodCloud}>{genreMood.moods.map((mood) => <span key={mood.name}>{mood.name}<small>{formatNumber(mood.count)}</small></span>)}</div>
          ) : <p className={styles.muted}>Mood metadata has not been recorded yet.</p>}
        </Surface>
      </div>

      <Surface>
        <SectionHeader title="Milestones collection" detail="Moments earned through the life of your archive" />
        <div className={styles.milestones}>
          {legacy.milestones.map((milestone) => (
            <article data-unlocked={milestone.unlocked || undefined} key={milestone.name}>
              <span className={styles.milestoneIcon}>
                {milestone.unlocked ? <XpIcon name="trophy" size={34} /> : <LockKeyhole size={22} />}
              </span>
              <div className={styles.milestoneCopy}>
                <div><h3>{milestone.name}</h3>{milestone.unlocked ? <span><Check size={13} /> Unlocked</span> : <span>Locked</span>}</div>
                <p>{milestone.description}</p>
                <div className="meter"><i style={{ width: `${milestone.progress}%` }} /></div>
                <small>{milestone.reachedAt ? `Reached ${formatDate(milestone.reachedAt)}` : `${formatPlays(milestone.remaining)} to go`}</small>
              </div>
            </article>
          ))}
        </div>
      </Surface>
    </div>
  );
}
