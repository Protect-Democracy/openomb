// Dependencies
import { json } from '@sveltejs/kit';
import { mApprovers } from '$queries/files';

// Types
import type { RequestHandler } from './$types';

/**
 * Approvers (OMB officials, by title) with file counts and most recent
 * approval, most active first.  `approverTitleId` works with the search
 * endpoint's `approver` parameter and the /approver/[approverId] page.
 */
export const GET: RequestHandler = async () => {
  return json({
    query: {},
    results: await mApprovers()
  });
};
