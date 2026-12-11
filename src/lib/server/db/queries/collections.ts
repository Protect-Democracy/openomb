/**
 * Queries centered around collections.
 */

// Dependencies
import { desc, eq, isNotNull } from 'drizzle-orm';
import { db } from '$db/connection';
import { collections } from '$schema/collections';
import { memoizeDataAsync } from '$server/cache';

/**
 * Get complete list of completed collections.
 */
export const completed = async function () {
  const found = await db
    .select()
    .from(collections)
    .where(isNotNull(collections.complete))
    .orderBy(desc(collections.complete));

  return found || [];
};

/**
 * Last updated date of collections
 */
export const lastUpdated = async function () {
  const result = await db
    .select()
    .from(collections)
    .where(eq(collections.status, 'completed'))
    .orderBy(desc(collections.complete))
    .limit(1);

  return result[0];
};
export type LastUpdatedResult = Awaited<ReturnType<typeof lastUpdated>>;

// Only changes when a collection completes, which is followed by the daily
// cache refresh, so the shared data cache is safe here.
export const mLastUpdated = memoizeDataAsync(lastUpdated);
