/**
 * How current OpenOMB's data is, and when it next changes.  Shared by the
 * `/api/v1/status` route and the MCP `get_data_status` tool, so scripts and
 * AI assistants can cache results until the next update.
 * @module
 */
import { dateForCacheInvalidation } from '$lib/utilities';
import { mLastUpdated } from '$queries/collections';
import { mFileStats } from '$queries/files';
import { mTafsStats } from '$queries/tafs';

/**
 * When the data was last updated and is next expected to change.
 */
export async function dataFreshness() {
  const last = await mLastUpdated();
  // dateForCacheInvalidation() is "now + seconds until refresh", so it drifts by
  // milliseconds between calls.  The refresh is always on a whole minute, so
  // round to it: equal calls then get equal `validUntil` values (and cache keys).
  const minuteMs = 60_000;
  const nextUpdate = new Date(
    Math.round(dateForCacheInvalidation().getTime() / minuteMs) * minuteMs
  );
  return {
    /** When the last data collection completed (ISO), or null if never. */
    lastUpdated: last?.complete?.toISOString() ?? null,
    /**
     * When results may next change (ISO): the daily cache refresh after
     * collection.  Results can be reused until then.
     */
    nextExpectedUpdate: nextUpdate.toISOString()
  };
}

/**
 * Full data status: freshness and dataset counts.  Only values computed from
 * the database and code; descriptions of the collection schedule belong with
 * the caller (e.g. the MCP tool), since the schedule is set elsewhere.
 */
export async function dataStatus() {
  const [freshness, tafsStats, fileStats] = await Promise.all([
    dataFreshness(),
    mTafsStats(),
    mFileStats()
  ]);
  return {
    ...freshness,
    counts: {
      accounts: tafsStats.totalAccounts ?? null,
      // Postgres avg() comes back as a numeric string
      averageIterationsPerTafsYear:
        tafsStats.averageIterations === null
          ? null
          : Math.round(Number(tafsStats.averageIterations) * 10) / 10,
      filesApprovedThisWeek: fileStats.filesApprovedThisWeek ?? null,
      filesApprovedThisMonth: fileStats.filesApprovedThisMonth ?? null,
      filesCurrentFiscalYear: fileStats.filesCurrentFiscalYear ?? null
    }
  };
}
export type DataStatus = Awaited<ReturnType<typeof dataStatus>>;
