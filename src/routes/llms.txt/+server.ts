// Dependencies
import { llmsTxt } from '$lib/content/llms';
import { environmentVariables } from '$server/utilities';
import { isMcpListed } from '$server/mcp/access';

// Types
import type { RequestHandler } from './$types';

/**
 * `/llms.txt` (https://llmstxt.org): a guide for AI tools to the site's API
 * and, when it is open to everyone, its MCP server.  Served as plain text so
 * it shows in a browser rather than downloading.
 */
export const GET: RequestHandler = async ({ url }) => {
  return new Response(
    llmsTxt({ origin: url.origin, includeMcp: isMcpListed(environmentVariables()) }),
    { headers: { 'Content-Type': 'text/plain; charset=utf-8' } }
  );
};
