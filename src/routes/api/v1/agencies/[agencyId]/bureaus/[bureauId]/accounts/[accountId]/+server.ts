// Dependencies
import { json } from '@sveltejs/kit';
import { groupTafsByAccount } from '$lib/accounts';
import { mAccountDetails, mTafsByAccount } from '$queries/tafs';

// Types
import type { RequestHandler } from './$types';

/**
 * One account's details, first and last approval, and its TAFS grouped by
 * fiscal year with each iteration's file and approval date.
 *
 * Query parameters:
 * - `fiscalYear`: Only include TAFS iterations for this fiscal year.
 */
export const GET: RequestHandler = async ({ params, url }) => {
  const { agencyId, bureauId, accountId } = params;
  const fiscalYearParam = url.searchParams.get('fiscalYear');
  const fiscalYear = fiscalYearParam ? Number.parseInt(fiscalYearParam, 10) : undefined;
  if (fiscalYear !== undefined && Number.isNaN(fiscalYear)) {
    return json(
      { error: true, status: 400, message: `fiscalYear must be a year, e.g. 2026` },
      { status: 400 }
    );
  }

  const account = await mAccountDetails(agencyId, bureauId, accountId);
  if (!account) {
    return json({ error: true, status: 404, message: `Account not found` }, { status: 404 });
  }

  const grouped = groupTafsByAccount(await mTafsByAccount(agencyId, bureauId, accountId), {
    fiscalYear
  });

  return json({
    query: { agencyId, bureauId, accountId, fiscalYear },
    results: { ...account, ...grouped }
  });
};
