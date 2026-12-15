// Dependencies
import { json } from '@sveltejs/kit';
import { dataStatus } from '$server/data-status';

// Types
import type { RequestHandler } from './$types';

/**
 * How current the data is: when it was last collected, when it next expects
 * to change (`nextExpectedUpdate`), and dataset counts.  Results from any endpoint can be cached until
 * `nextExpectedUpdate`.
 */
export const GET: RequestHandler = async () => {
  return json({
    query: {},
    results: await dataStatus()
  });
};
