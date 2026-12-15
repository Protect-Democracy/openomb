// Dependencies
import { json } from '@sveltejs/kit';
import { DateTime } from 'luxon';
import { approvalCountsByMonth } from '$queries/files';

// Types
import type { RequestHandler } from './$types';

/**
 * Number of files approved per month, with a total.  Files without an
 * approval date (spend plans) are not counted.
 *
 * Query parameters (all optional):
 * - `agencyId`, `bureauId`: Files with TAFS in this agency or bureau.
 *   `bureauId` requires `agencyId`.
 * - `approverId`: Files approved by this approver.
 * - `folderId`: Files in this OMB folder.
 * - `startDate`, `endDate`: YYYY-MM-DD; whole months from and to these dates.
 */
export const GET: RequestHandler = async ({ url }) => {
  const u = (p: string) => url.searchParams.get(p) || undefined;
  const filters = {
    agencyId: u('agencyId'),
    bureauId: u('bureauId'),
    approverId: u('approverId'),
    folderId: u('folderId')
  };
  const range = { startDate: u('startDate'), endDate: u('endDate') };

  if (filters.bureauId && !filters.agencyId) {
    return json(
      { error: true, status: 400, message: `bureauId requires agencyId` },
      { status: 400 }
    );
  }
  const dates: { startDate?: DateTime; endDate?: DateTime } = {};
  for (const name of ['startDate', 'endDate'] as const) {
    const value = range[name];
    if (!value) {
      continue;
    }
    dates[name] = DateTime.fromISO(value, { zone: 'utc' });
    if (!dates[name].isValid) {
      return json(
        { error: true, status: 400, message: `${name} must be a date, e.g. 2026-01-31` },
        { status: 400 }
      );
    }
  }

  return json({
    query: { ...filters, ...range },
    results: await approvalCountsByMonth(filters, dates)
  });
};
