/**
 * Queries centered around tafs.
 */

// Dependencies
import { eq, and, countDistinct, max, min, count, avg, isNotNull, sql } from 'drizzle-orm';
import { db } from '$db/connection';
import { files } from '$schema/files';
import { tafs } from '$schema/tafs';
import { mBureauDetails } from './agencies';
import { memoizeDataAsync } from '$server/cache';
import { findNewAccounts } from '$lib/accounts';

/**
 * TAFS statistics
 */
export const tafsStats = async function () {
  // Total number of accounts
  const totalAccounts = await db.select({ count: count() }).from(
    db
      .selectDistinct({
        budgetAgencyTitleId: tafs.budgetAgencyTitleId,
        budgetBureauTitleId: tafs.budgetBureauTitleId,
        accountId: tafs.accountId
      })
      .from(tafs)
      .as('accounts')
  );

  // Average iterations
  const maxIterations = db
    .select({
      tafsId: tafs.tafsId,
      fiscalYear: tafs.fiscalYear,
      maxIteration: max(tafs.iteration).as('maxIteration')
    })
    .from(tafs)
    .groupBy(tafs.tafsId, tafs.fiscalYear)
    .as('maxIterations');
  const averageIterations = await db
    .select({ avg: avg(maxIterations.maxIteration) })
    .from(maxIterations);

  return {
    totalAccounts: totalAccounts[0].count,
    averageIterations: averageIterations[0].avg
  };
};
export type TafsStatsResult = Awaited<ReturnType<typeof tafsStats>>;

/**
 * All accounts
 */
export const accounts = async function () {
  return db
    .selectDistinct({
      budgetAgencyTitle: tafs.budgetAgencyTitle,
      budgetAgencyTitleId: tafs.budgetAgencyTitleId,
      budgetBureauTitle: tafs.budgetBureauTitle,
      budgetBureauTitleId: tafs.budgetBureauTitleId,
      accountTitle: tafs.accountTitle,
      accountTitleId: tafs.accountTitleId
    })
    .from(tafs)
    .orderBy(tafs.budgetAgencyTitle, tafs.budgetBureauTitle, tafs.accountTitle);
};
export type AccountsResult = Awaited<ReturnType<typeof accounts>>;

/**
 * Get accounts for a bureau (and agency).
 */
export const accountsByBureau = async function (
  budgetAgencyTitleId: string,
  budgetBureauTitleId: string
) {
  return db
    .select({
      accountTitle: tafs.accountTitle,
      accountTitleId: tafs.accountTitleId,
      fileCount: countDistinct(tafs.fileId)
    })
    .from(tafs)
    .innerJoin(files, eq(tafs.fileId, files.fileId))
    .where(
      and(
        eq(tafs.budgetAgencyTitleId, budgetAgencyTitleId),
        eq(tafs.budgetBureauTitleId, budgetBureauTitleId)
      )
    )
    .groupBy(tafs.accountTitle, tafs.accountTitleId)
    .orderBy(tafs.accountTitle);
};
export type AccountsByBureauResult = Awaited<ReturnType<typeof accountsByBureau>>;

/**
 * Account details given an account title ID.
 */
export const accountDetails = async function (
  budgetAgencyTitleId: string,
  budgetBureauTitleId: string,
  accountTitleId: string
) {
  const filesFromAccount = await db
    .selectDistinct({
      accountTitle: tafs.accountTitle,
      accountTitleId: tafs.accountTitleId,
      fileId: tafs.fileId
    })
    .from(tafs)
    .where(
      and(
        eq(tafs.budgetAgencyTitleId, budgetAgencyTitleId),
        eq(tafs.budgetBureauTitleId, budgetBureauTitleId),
        eq(tafs.accountTitleId, accountTitleId)
      )
    );

  // If none found
  if (!filesFromAccount || filesFromAccount.length === 0) {
    return null;
  }

  // Get bureau details. Memoized so account pages don't re-run the bureau and agency union
  // queries. TODO: This means accountDetails() can return a cached nested bureau.
  const bureau = await mBureauDetails(budgetAgencyTitleId, budgetBureauTitleId);
  if (!bureau) {
    throw new Error(
      `Unable to find Bureau "${budgetBureauTitleId}" when looking up Account "${accountTitleId}"`
    );
  }

  return {
    accountTitle: filesFromAccount[0].accountTitle,
    accountTitleId: filesFromAccount[0].accountTitleId,
    fileCount: filesFromAccount.length,
    bureau
  };
};
export type AccountDetailsResult = Awaited<ReturnType<typeof accountDetails>>;

/**
 * Get TAFS by account title ID.
 */
export const tafsByAccount = async function (
  budgetAgencyTitleId: string,
  budgetBureauTitleId: string,
  accountTitleId: string
) {
  return await db
    .select({
      tafsId: tafs.tafsId,
      tafsFormattedId: tafs.tafsFormattedId,
      cgacAgency: tafs.cgacAgency,
      cgacAcct: tafs.cgacAcct,
      allocationAgencyCode: tafs.allocationAgencyCode,
      allocationSubacct: tafs.allocationSubacct,
      beginPoa: tafs.beginPoa,
      endPoa: tafs.endPoa,
      iteration: tafs.iteration,
      fiscalYear: tafs.fiscalYear,
      tafsTableId: tafs.tafsTableId,
      fileId: tafs.fileId,
      approvalTimestamp: files.approvalTimestamp
    })
    .from(tafs)
    .innerJoin(files, eq(tafs.fileId, files.fileId))
    .where(
      and(
        eq(tafs.budgetAgencyTitleId, budgetAgencyTitleId),
        eq(tafs.budgetBureauTitleId, budgetBureauTitleId),
        eq(tafs.accountTitleId, accountTitleId)
      )
    )
    .orderBy(tafs.tafsId, tafs.fiscalYear, tafs.iteration);
};
export type TafsByAccountResult = Awaited<ReturnType<typeof tafsByAccount>>;

/**
 * When each account was first and last approved, across all of its TAFS and
 * files.  Used to find accounts that are new to the data (`findNewAccounts()`
 * in `$lib/accounts`).
 *
 * Uses the files' approval dates, not `tafs.createdAt`, which is reset whenever
 * a file is reloaded.  Files without an approval date (spend plans) are left
 * out.  `treasuryAccountIds` are the Treasury account codes (`tafs.accountId`)
 * seen for the account, used to spot accounts that were renamed or moved.
 */
export const accountsFirstApproved = async function () {
  return db
    .select({
      budgetAgencyTitle: max(tafs.budgetAgencyTitle),
      budgetAgencyTitleId: tafs.budgetAgencyTitleId,
      budgetBureauTitle: max(tafs.budgetBureauTitle),
      budgetBureauTitleId: tafs.budgetBureauTitleId,
      accountTitle: max(tafs.accountTitle),
      accountTitleId: tafs.accountTitleId,
      treasuryAccountIds: sql<string[]>`array_agg(distinct ${tafs.accountId})`,
      firstApproved: min(files.approvalTimestamp),
      lastApproved: max(files.approvalTimestamp),
      // The earliest approved file, ties broken by id so the result is stable
      firstFileId: sql<string>`(array_agg(${files.fileId} order by ${files.approvalTimestamp}, ${files.fileId}))[1]`,
      fileCount: countDistinct(files.fileId)
    })
    .from(tafs)
    .innerJoin(files, eq(tafs.fileId, files.fileId))
    .where(
      and(
        isNotNull(files.approvalTimestamp),
        isNotNull(tafs.budgetAgencyTitleId),
        isNotNull(tafs.budgetBureauTitleId),
        isNotNull(tafs.accountTitleId)
      )
    )
    .groupBy(tafs.budgetAgencyTitleId, tafs.budgetBureauTitleId, tafs.accountTitleId);
};
export type AccountsFirstApprovedResult = Awaited<ReturnType<typeof accountsFirstApproved>>;

// Memoized
export const mAccounts = memoizeDataAsync(accounts);
export const mTafsStats = memoizeDataAsync(tafsStats);
export const mAccountDetails = memoizeDataAsync(accountDetails);
export const mAccountsByBureau = memoizeDataAsync(accountsByBureau);
export const mTafsByAccount = memoizeDataAsync(tafsByAccount);
export const mAccountsFirstApproved = memoizeDataAsync(accountsFirstApproved);

/**
 * Accounts first approved on or after a date (see `findNewAccounts()`).
 * Shared by `/api/v1/accounts/new` and the MCP `find_new_accounts` tool.
 *
 * Filters in memory over the cached `mAccountsFirstApproved()` result, so every
 * date and agency reuses one query; it is one row per account.
 *
 * @param options - Same options as `findNewAccounts()`.
 */
export const newAccounts = async function (options: Parameters<typeof findNewAccounts>[1]) {
  return findNewAccounts(await mAccountsFirstApproved(), options);
};
