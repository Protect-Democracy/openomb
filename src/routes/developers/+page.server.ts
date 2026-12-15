import { mLastUpdated } from '$queries/collections';
import { environmentVariables } from '$server/utilities';
import { isMcpListed } from '$server/mcp/access';

import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ url }) => {
  return {
    lastUpdated: await mLastUpdated(),
    // The AI assistants (MCP) section is only shown when the server is
    // enabled and open to everyone (no token required)
    mcpListed: isMcpListed(environmentVariables()),
    mcpUrl: new URL('/mcp', url.origin).toString(),
    pageMeta: {
      title: 'Developers and Researchers',
      description:
        'Information for developers in using provided API endpoints to view public OMB apportionment data'
    }
  };
};
