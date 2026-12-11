import { mLastUpdated } from '$queries/collections';

/** @type {import('./$types').PageLoad} */
export async function load() {
  return {
    lastUpdated: await mLastUpdated(),
    pageMeta: {
      title: 'Developers and Researchers',
      description:
        'Information for developers in using provided API endpoints to view public OMB apportionment data'
    }
  };
}
