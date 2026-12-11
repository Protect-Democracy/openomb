/**
 * OpenOMB MCP (Model Context Protocol) server (beta).
 *
 * Tools use the same (memoized) query functions as the website and REST API,
 * so results match what users see on the site.  Request limits are enforced
 * by the HTTP route.  See `docs/MCP.md`.
 * @module
 */
import { McpServer } from '@modelcontextprotocol/server';
import { siteName } from '$config';
import { mcpInstructions } from '$lib/content/mcp';
import { packageJson } from '$server/utilities';
import { registerGetFaq } from './tools/get-faq';
import { registerSearchApportionments } from './tools/search-apportionments';
import { registerRecentApportionments } from './tools/recent-apportionments';
import { registerGetApportionment } from './tools/get-apportionment';
import { registerGetApportionmentSource } from './tools/get-apportionment-source';

/**
 * What each tool needs to do its work.
 */
export interface McpToolContext {
  /** Origin of the site, used to build links users can verify against. */
  siteOrigin: string;
}

/**
 * Create a fresh MCP server instance.  The HTTP route creates one per
 * request (stateless serving), so instances hold no state between requests.
 *
 * @param options.siteOrigin - Origin of the site serving the request.
 */
export function createMcpServer({ siteOrigin }: { siteOrigin: string }): McpServer {
  const server = new McpServer(
    {
      name: 'openomb',
      title: `${siteName} (beta)`,
      version: packageJson.version,
      websiteUrl: siteOrigin
    },
    { instructions: mcpInstructions }
  );

  const context: McpToolContext = { siteOrigin };
  registerGetFaq(server, context);
  registerSearchApportionments(server, context);
  registerRecentApportionments(server, context);
  registerGetApportionment(server, context);
  registerGetApportionmentSource(server, context);

  return server;
}
