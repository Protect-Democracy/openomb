// Dependencies
import { json } from '@sveltejs/kit';
import { parseInclude } from '$lib/utilities';
import { fileDetails } from '$queries/files';

// Types
import type { RequestHandler } from './$types';
import type { FileDetailsResult } from '$queries/files';

// Parts of a file that can be requested; file-level fields are always included
const fileParts = ['summary', 'tafs', 'lines', 'iterations', 'footnotes'] as const;
type FilePart = (typeof fileParts)[number];

/**
 * Keep only the requested parts of a file.  `lines` and `iterations` are
 * parts of each TAFS, so either one includes the TAFS.
 */
function pickFileParts(file: FileDetailsResult, include: FilePart[]) {
  const { tafs, footnotes, ...fields } = file;
  const withTafs = ['tafs', 'lines', 'iterations'].some((p) => include.includes(p as FilePart));
  return {
    ...fields,
    ...(withTafs && {
      tafs: tafs.map(({ lines, iterations, ...tafsFields }) => ({
        ...tafsFields,
        ...(include.includes('lines') && { lines }),
        ...(include.includes('iterations') && { iterations })
      }))
    }),
    ...(include.includes('footnotes') && { footnotes })
  };
}

/**
 * Get a specific file by ID.
 *
 * Query parameters:
 * - `sourceData`: Include OMB's original data.
 * - `include`: Comma-separated parts to return: `summary` (file fields only),
 *   `tafs`, `lines`, `iterations`, `footnotes`, or `all` (the default).
 */
export const GET: RequestHandler = async ({ params, url }) => {
  const sourceData = !!(url.searchParams.get('sourceData') || '');
  const include = parseInclude(url.searchParams.get('include'), fileParts);
  if (!include) {
    return json(
      {
        error: true,
        status: 400,
        message: `include must be one or more of: ${fileParts.join(', ')}, all`
      },
      { status: 400 }
    );
  }

  const file = await fileDetails(params.fileId, sourceData);
  if (!file) {
    return json({ error: true, status: 404, message: `File not found` }, { status: 404 });
  }

  return json({
    status: 200,
    query: { sourceData, include },
    results: pickFileParts(file, include)
  });
};
