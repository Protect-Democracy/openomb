// Dependencies
import { json } from '@sveltejs/kit';
import { mBureauDetails } from '$queries/agencies';
import { mAccountsByBureau } from '$queries/tafs';

// Types
import type { RequestHandler } from './$types';

/**
 * One bureau's details and its accounts, as on the bureau page.
 */
export const GET: RequestHandler = async ({ params }) => {
  const { agencyId, bureauId } = params;
  const bureau = await mBureauDetails(agencyId, bureauId);
  if (!bureau) {
    return json({ error: true, status: 404, message: `Bureau not found` }, { status: 404 });
  }

  return json({
    query: { agencyId, bureauId },
    results: { ...bureau, accounts: await mAccountsByBureau(agencyId, bureauId) }
  });
};
