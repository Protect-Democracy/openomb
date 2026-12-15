// Dependencies
import { json } from '@sveltejs/kit';
import { mAgencyDetails, mBureausByAgency } from '$queries/agencies';

// Types
import type { RequestHandler } from './$types';

/**
 * One agency's details and its bureaus, as on the agency page.
 */
export const GET: RequestHandler = async ({ params }) => {
  const agency = await mAgencyDetails(params.agencyId);
  if (!agency) {
    return json({ error: true, status: 404, message: `Agency not found` }, { status: 404 });
  }

  return json({
    query: { agencyId: params.agencyId },
    results: { ...agency, bureaus: await mBureausByAgency(params.agencyId) }
  });
};
