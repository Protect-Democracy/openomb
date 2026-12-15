// Dependencies
import { json } from '@sveltejs/kit';
import { parseNewAccountsSince } from '$lib/accounts';
import { parsePageIndex, parsePageSize } from '$lib/utilities';
import { newAccounts } from '$queries/tafs';

// Types
import type { RequestHandler } from './$types';

/**
 * Accounts first approved on or after a date, most recent first: their first
 * appearance in OpenOMB's data, not necessarily newly created by law.
 * `possiblyRenamedFrom` is set when an earlier account had the same Treasury
 * account code, so the account may have been renamed or moved.
 *
 * Query parameters:
 * - `since`: YYYY-MM-DD; defaults to 90 days ago.  Moved up to `baseline`
 *   (returned in `query`) if earlier, since accounts in the first year of data
 *   are not reliably new.
 * - `agencyId`, `bureauId`: Only this agency's or bureau's accounts.
 *   `bureauId` requires `agencyId`.
 * - `page`, `limit`: Paging; 50 per page by default, 100 at most.
 */
export const GET: RequestHandler = async ({ url }) => {
  const u = (p: string) => url.searchParams.get(p) || undefined;
  const agencyId = u('agencyId');
  const bureauId = u('bureauId');

  const since = parseNewAccountsSince(u('since'));
  if (!since) {
    return json(
      { error: true, status: 400, message: `since must be a date, e.g. 2026-01-31` },
      { status: 400 }
    );
  }
  if (bureauId && !agencyId) {
    return json(
      { error: true, status: 400, message: `bureauId requires agencyId` },
      { status: 400 }
    );
  }

  const found = await newAccounts({ since, agencyId, bureauId });
  const page = parsePageIndex(u('page') ?? null);
  const size = parsePageSize(u('limit') ?? null, 50, 100);
  const offset = (page - 1) * size;
  const count = found.accounts.length;

  return json({
    query: { since: found.since, baseline: found.baseline, agencyId, bureauId },
    paging: { page, offset, pages: Math.ceil(count / size), size, count },
    results: found.accounts.slice(offset, offset + size)
  });
};
