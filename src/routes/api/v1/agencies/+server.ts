// Dependencies
import { json } from '@sveltejs/kit';
import { mAgencies } from '$queries/agencies';

// Types
import type { RequestHandler } from './$types';

/**
 * All agencies (by name) with file counts and most recent approval.  The
 * same data as the /explore page.
 */
export const GET: RequestHandler = async () => {
  return json({
    query: {},
    results: await mAgencies('names')
  });
};
