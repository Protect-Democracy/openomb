/**
 * Shaping account data for the API and MCP server.
 * @module
 */
import { DateTime } from 'luxon';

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

/**
 * One account with its first and last approval, as returned by
 * `accountsFirstApproved()`.
 */
export interface AccountFirstApprovedRow {
  budgetAgencyTitle: string | null;
  budgetAgencyTitleId: string | null;
  budgetBureauTitle: string | null;
  budgetBureauTitleId: string | null;
  accountTitle: string | null;
  accountTitleId: string | null;
  treasuryAccountIds: string[] | null;
  firstApproved: Date | null;
  lastApproved: Date | null;
  firstFileId: string | null;
  fileCount: number;
}

/** An account's ids and titles. */
export interface AccountRef {
  agencyId: string;
  agency: string | null;
  bureauId: string;
  bureau: string | null;
  accountId: string;
  account: string | null;
}

export interface NewAccount extends AccountRef {
  firstApproved: string;
  lastApproved: string | null;
  firstFileId: string | null;
  fileCount: number;
  /**
   * An earlier account with the same Treasury account code but a different
   * agency, bureau, or account title: this one may be a rename or move of it
   * rather than a new account.
   */
  possiblyRenamedFrom: (AccountRef & { lastApproved: string | null }) | null;
}

/**
 * Months after the earliest approval in the data before an account's first
 * approval counts as "new".  Many accounts are only apportioned once a year,
 * so in the first year every account appears for the first time just because
 * that is when the data starts.
 */
export const newAccountBaselineMonths = 12;

/**
 * Find accounts first approved on or after a date: their first appearance in
 * the data, not necessarily newly created by law.
 *
 * @param rows - Every account's first and last approval (`accountsFirstApproved()`).
 * @param options.since - Earliest first approval to include.  Moved up to the
 *   baseline if earlier, since accounts before then aren't reliably new.
 * @param options.agencyId - Only this agency's accounts.
 * @param options.bureauId - Only this bureau's accounts (with `agencyId`).
 * @returns The baseline (earliest approval plus `newAccountBaselineMonths`),
 *   the `since` actually used, and matching accounts, most recent first.
 */
export function findNewAccounts(
  rows: AccountFirstApprovedRow[],
  options: { since: Date; agencyId?: string; bureauId?: string }
): { baseline: string | null; since: string | null; accounts: NewAccount[] } {
  const accounts = rows
    .map((row) => ({ row, first: row.firstApproved, last: row.lastApproved }))
    .filter(
      (a): a is typeof a & { first: Date } =>
        a.first !== null &&
        !!a.row.budgetAgencyTitleId &&
        !!a.row.budgetBureauTitleId &&
        !!a.row.accountTitleId
    );
  if (accounts.length === 0) {
    return { baseline: null, since: null, accounts: [] };
  }

  const dataStart = Math.min(...accounts.map((a) => a.first.getTime()));
  const baseline = DateTime.fromMillis(dataStart, { zone: 'utc' })
    .plus({ months: newAccountBaselineMonths })
    .toJSDate();
  const since = options.since > baseline ? options.since : baseline;

  const ref = ({ row }: (typeof accounts)[number]): AccountRef => ({
    agencyId: row.budgetAgencyTitleId as string,
    agency: row.budgetAgencyTitle,
    bureauId: row.budgetBureauTitleId as string,
    bureau: row.budgetBureauTitle,
    accountId: row.accountTitleId as string,
    account: row.accountTitle
  });
  const key = (a: AccountRef) => `${a.agencyId}/${a.bureauId}/${a.accountId}`;

  // Accounts by Treasury account code, to find earlier accounts with the same code
  const byTreasuryId = new Map<string, (typeof accounts)[number][]>();
  for (const account of accounts) {
    for (const treasuryId of account.row.treasuryAccountIds ?? []) {
      byTreasuryId.set(treasuryId, [...(byTreasuryId.get(treasuryId) ?? []), account]);
    }
  }

  return {
    baseline: baseline.toISOString(),
    since: since.toISOString(),
    accounts: accounts
      .filter(
        (a) =>
          a.first >= since &&
          (!options.agencyId || a.row.budgetAgencyTitleId === options.agencyId) &&
          (!options.bureauId || a.row.budgetBureauTitleId === options.bureauId)
      )
      .map((account) => {
        const thisKey = key(ref(account));
        // The most recently approved earlier account sharing a Treasury code
        const previous = (account.row.treasuryAccountIds ?? [])
          .flatMap((treasuryId) => byTreasuryId.get(treasuryId) ?? [])
          .filter((other) => key(ref(other)) !== thisKey && other.first < account.first)
          .sort((a, b) => (b.last?.getTime() ?? 0) - (a.last?.getTime() ?? 0))[0];

        return {
          ...ref(account),
          firstApproved: account.first.toISOString(),
          lastApproved: account.last?.toISOString() ?? null,
          firstFileId: account.row.firstFileId,
          fileCount: Number(account.row.fileCount),
          possiblyRenamedFrom: previous
            ? { ...ref(previous), lastApproved: previous.last?.toISOString() ?? null }
            : null
        };
      })
      .sort(
        (a, b) =>
          b.firstApproved.localeCompare(a.firstApproved) ||
          (a.account ?? '').localeCompare(b.account ?? '')
      )
  };
}

/** How far back to look for new accounts when no `since` date is given. */
export const newAccountsDefaultDays = 90;

/**
 * Parse a `since` date (YYYY-MM-DD) for `findNewAccounts()`.
 *
 * @param value - Date string, or empty for the default.
 * @param now - Current time (for tests).
 * @returns The date, `newAccountsDefaultDays` before `now` when empty, or
 *   null when invalid.
 */
export function parseNewAccountsSince(
  value?: string | null,
  now: DateTime = DateTime.utc()
): Date | null {
  if (!value) {
    return now.minus({ days: newAccountsDefaultDays }).toJSDate();
  }
  const date = DateTime.fromISO(value, { zone: 'utc' });
  return date.isValid ? date.startOf('day').toJSDate() : null;
}
