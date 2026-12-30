import Link from "next/link";
import { getBackupStatus, getSyncStatus } from "@/lib/discovery";
import { sql } from "@/lib/db";
import { PageHeader, Surface, SectionHeader, StatTile } from "@/components/ui";
import { formatNumber, formatRelativeDate } from "@/lib/format";
import styles from "./sync.module.css";

export const dynamic = "force-dynamic";

type SyncRun = {
  id: string | number;
  started_at: string | Date;
  status: string;
  inserted: number | string | null;
  stop_reason: string | null;
  error_code: string | null;
  github_run_id: string | null;
  source: string | null;
};

type RunState = "idle" | "added" | "issue";

function getRunState(run: SyncRun): RunState {
  if (run.status !== "success") return "issue";
  return Number(run.inserted) > 0 ? "added" : "idle";
}

function formatProvider(source: string | null | undefined) {
  if (source === "server") return "Own server";
  if (source === "supabase_edge") return "Supabase";
  return "GitHub";
}

function formatRunTime(value: string | Date) {
  return new Date(value).toLocaleString("en-GB", {
    timeZone: "Europe/Istanbul",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatRunSentence(run: SyncRun) {
  const inserted = Number(run.inserted) || 0;
  const detail = run.error_code || run.stop_reason;

  if (run.status === "success") {
    return `${formatNumber(inserted)} new ${inserted === 1 ? "play" : "plays"}`;
  }
  if (run.status === "failed") {
    return detail ? `Failed: ${detail}` : "Failed";
  }
  if (run.status === "warning") {
    const base = detail ? `Warning: ${detail}` : "Warning";
    return inserted > 0
      ? `${base} (${formatNumber(inserted)} new ${inserted === 1 ? "play" : "plays"})`
      : base;
  }
  const label = run.status ? run.status[0].toUpperCase() + run.status.slice(1) : "Check";
  return detail ? `${label}: ${detail}` : label;
}

export default async function SyncPage() {
  const [data, backup, rows] = await Promise.all([
    getSyncStatus(),
    getBackupStatus(),
    sql`SELECT * FROM public.music_sync_runs ORDER BY started_at DESC LIMIT 200`,
  ]);

  // A check still under way has not worked or failed yet.
  const runs = (rows as unknown as SyncRun[]).filter((run) => run.status !== "running");
  const recentChecks = runs.slice(0, 60).reverse();
  const workedCount = recentChecks.filter((run) => run.status === "success").length;
  const stripSummary = `${workedCount} of the last ${recentChecks.length} ${recentChecks.length === 1 ? "check" : "checks"} worked`;
  const notableRuns = runs
    .filter((run) => Number(run.inserted) > 0 || run.status !== "success")
    .slice(0, 12);

  return (
    <div className="page-stack">
      <PageHeader
        eyebrow="Archive health"
        title="Is everything arriving?"
        description="Successful sync time and your last listen are separate signals."
      />
      <section className="stats-grid">
        <StatTile
          label="Last successful sync"
          value={data.last_success ? formatRelativeDate(data.last_success) : "Waiting for first run"}
        />
        <StatTile
          label="Last listen"
          value={data.last_play ? formatRelativeDate(data.last_play) : "No plays yet"}
        />
        <StatTile
          label="Recorded plays"
          value={formatNumber(data.total)}
          detail={backup ? `${backup.recent ? "Backed up" : "Backup is late. Last one:"} ${backup.finished_at ? formatRelativeDate(backup.finished_at) : "never"}` : undefined}
        />
        <StatTile
          label="Tracker"
          value={data.sync_recent === true && data.latest?.status !== "failed" ? "Running" : "Needs attention"}
        />
      </section>
      <Surface>
        <SectionHeader title="Recent activity" />
        {recentChecks.length > 0 ? (
          <>
            <div className={styles.stripBlock}>
              <div className={styles.stripHeader}>
                <p className={styles.stripSummary}>{stripSummary}</p>
                <span className={styles.stripRange} aria-hidden="true">
                  Oldest to newest
                </span>
              </div>
              <div className={styles.strip} role="img" aria-label={stripSummary}>
                {recentChecks.map((run) => {
                  const state = getRunState(run);
                  return (
                    <span
                      key={run.id}
                      className={styles.tick}
                      data-state={state}
                      title={`${formatRunTime(run.started_at)} · ${state === "idle" ? "No new plays" : formatRunSentence(run)}`}
                    />
                  );
                })}
              </div>
            </div>
            {notableRuns.length > 0 ? (
              <ul className={styles.runList} aria-label="Notable tracker runs">
                {notableRuns.map((run) => {
                  const state = getRunState(run);
                  return (
                    <li key={run.id} className={styles.runItem}>
                      <time
                        className={styles.runTime}
                        dateTime={new Date(run.started_at).toISOString()}
                      >
                        {formatRunTime(run.started_at)}
                      </time>
                      <span className={styles.runSummary} data-state={state}>
                        {formatRunSentence(run)}
                      </span>
                      <span className={styles.runMeta}>
                        <span className={styles.runProvider}>{formatProvider(run.source)}</span>
                        {run.github_run_id ? (
                          <a
                            className={styles.runLink}
                            href={`https://github.com/atakankarataas/music-tracker/actions/runs/${encodeURIComponent(run.github_run_id)}`}
                            target="_blank"
                            rel="noreferrer"
                          >
                            Open run ↗
                          </a>
                        ) : null}
                      </span>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className={styles.empty}>No new plays in the latest checks.</p>
            )}
          </>
        ) : (
          <p className={styles.empty}>New runs will appear here after the updated tracker starts.</p>
        )}
        <p className={styles.note}>
          {data.latest?.source === "server"
            ? "Your server reads Spotify’s list every two minutes, and looks at the player every 15 seconds to catch songs you skip."
            : "New plays are read every two minutes, with a deeper scan daily. Songs you skip are missing until an export is imported."}{" "}
          Spotify’s list holds only the latest 50 plays, and offline listening shows up in an export. Importing an Extended Streaming History export reconciles older gaps.
        </p>
      </Surface>
      <Link className={`quiet-link ${styles.backLink}`} href="/">
        Back to overview
      </Link>
    </div>
  );
}
