// Dependencies
import { json } from '@sveltejs/kit';
import { fileSearchWithPaging } from '$queries/search';
import { parseUrlSearchParams } from '$lib/searches';
import { parsePageIndex, parsePageSize } from '$lib/utilities';

/**
 * Search files
 */
/** @type {import('./$types').RequestHandler} */
export async function GET({ url }) {
  const u = (p: string) => url.searchParams.get(p);

  const { paging, files } = await fileSearchWithPaging(parseUrlSearchParams(url.searchParams), {
    page: parsePageIndex(u('page')),
    size: parsePageSize(u('limit'), 50, 100),
    sort: u('sort') || undefined
  });

  return json({
    query: Object.fromEntries(url.searchParams.entries()),
    paging,
    results: files
  });
}
