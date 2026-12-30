import Link from "next/link";
import { getBackupStatus, getSyncStatus } from "@/lib/discovery";
import { formatRelativeDate } from "@/lib/format";
export async function SyncStatus() {
  const [data, backup] = await Promise.all([getSyncStatus(), getBackupStatus()]);
  // Freshness is decided by the database clock in getSyncStatus. Comparing against
  // Date.now() here would read the render-time clock, which React treats as impure.
  const recent = data.sync_recent === true;
  const failed = data.latest?.status === "failed";
  const backupLate = backup?.recent === false;
  return <Link href="/sync" className="sync-indicator" data-warning={!recent || failed || backupLate || undefined}>
    <i />{failed ? "Tracker needs attention" : recent && backupLate ? "Backup is late" : recent ? `Synced ${formatRelativeDate(data.last_success)}` : data.last_success ? "Sync is delayed" : "Sync monitoring ready"}
  </Link>;
}
