// Dependencies
import { json } from '@sveltejs/kit';
import { iterationChangeParts } from '$lib/iterations';
import { parseInclude } from '$lib/utilities';
import { iterationChanges } from '$queries/files';

// Types
import type { RequestHandler } from './$types';

/**
 * What changed in each of a file's TAFS since its previous iteration: line
 * amounts and footnotes, matched the same way as the file page's change
 * column.  The previous iteration may be in a different file
 * (`previous.fileId`).  `lines` and `footnotes` are null when there is no
 * previous iteration.
 *
 * Query parameters:
 * - `tafsId`: Only this TAFS (its id or formatted id).
 * - `include`: Comma-separated `lines`, `footnotes`, or `all` (the default).
 * - `unchanged`: `true` to also return unchanged lines and footnotes.
 */
export const GET: RequestHandler = async ({ params, url }) => {
  const include = parseInclude(url.searchParams.get('include'), iterationChangeParts);
  if (!include) {
    return json(
      {
        error: true,
        status: 400,
        message: `include must be one or more of: ${iterationChangeParts.join(', ')}, all`
      },
      { status: 400 }
    );
  }
  const query = {
    tafsId: url.searchParams.get('tafsId') || undefined,
    include,
    includeUnchanged: url.searchParams.get('unchanged') === 'true'
  };

  const changes = await iterationChanges(params.fileId, query);
  if (!changes) {
    return json({ error: true, status: 404, message: `File not found` }, { status: 404 });
  }

  return json({ query: { fileId: params.fileId, ...query }, results: changes });
};
