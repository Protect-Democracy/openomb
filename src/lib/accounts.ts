/**
 * Shaping account data for the API and MCP server.
 * @module
 */

/**
 * One TAFS row of an account, as returned by `tafsByAccount()`: one row per
 * TAFS per file (iteration).
 */
export interface AccountTafsRow {
  tafsId: string;
  tafsFormattedId: string | null;
  fiscalYear: number;
  iteration: number;
  fileId: string | null;
  approvalTimestamp: Date | null;
}

export interface AccountIteration {
  iteration: number;
  fileId: string | null;
  approvedAt: string | null;
}

export interface AccountTafs {
  tafsId: string;
  tafsFormattedId: string | null;
  fiscalYears: { fiscalYear: number; iterations: AccountIteration[] }[];
}

export interface GroupedAccountTafs {
  /** Earliest approval of any file for this account (ISO), or null. */
  firstApproved: string | null;
  /** Latest approval of any file for this account (ISO), or null. */
  lastApproved: string | null;
  tafs: AccountTafs[];
}

/**
 * Group an account's TAFS rows by TAFS, then fiscal year, with iterations in
 * order, and find the account's first and last approval.  Rows may arrive in
 * any order.
 *
 * @param rows - Rows from `tafsByAccount()`.
 * @param options.fiscalYear - Only include this fiscal year (first and last
 *   approval still cover all years).
 */
export function groupTafsByAccount(
  rows: readonly AccountTafsRow[],
  { fiscalYear }: { fiscalYear?: number } = {}
): GroupedAccountTafs {
  const approvals = rows
    .map((row) => row.approvalTimestamp?.getTime())
    .filter((time): time is number => time !== undefined && !Number.isNaN(time));

  const byTafs = new Map<string, AccountTafs>();
  for (const row of rows) {
    if (fiscalYear !== undefined && row.fiscalYear !== fiscalYear) {
      continue;
    }

    let tafs = byTafs.get(row.tafsId);
    if (!tafs) {
      tafs = { tafsId: row.tafsId, tafsFormattedId: row.tafsFormattedId, fiscalYears: [] };
      byTafs.set(row.tafsId, tafs);
    }

    let year = tafs.fiscalYears.find((y) => y.fiscalYear === row.fiscalYear);
    if (!year) {
      year = { fiscalYear: row.fiscalYear, iterations: [] };
      tafs.fiscalYears.push(year);
    }

    year.iterations.push({
      iteration: row.iteration,
      fileId: row.fileId,
      approvedAt: row.approvalTimestamp?.toISOString() ?? null
    });
  }

  const tafs = [...byTafs.values()].sort((a, b) => a.tafsId.localeCompare(b.tafsId));
  for (const t of tafs) {
    t.fiscalYears.sort((a, b) => a.fiscalYear - b.fiscalYear);
    for (const year of t.fiscalYears) {
      year.iterations.sort((a, b) => a.iteration - b.iteration);
    }
  }

  return {
    firstApproved: approvals.length ? new Date(Math.min(...approvals)).toISOString() : null,
    lastApproved: approvals.length ? new Date(Math.max(...approvals)).toISOString() : null,
    tafs
  };
}
