/**
 * MCP tool: most recently approved apportionments.
 * @module
 */
import * as z from 'zod';
import { mRecentlyApprovedWithTafs } from '$queries/files';
import { summarizeFile, toolResult } from '../format';

import type { McpServer } from '@modelcontextprotocol/server';
import type { McpToolContext } from '../server';

const maxLimit = 25;
const defaultLimit = 10;

/**
 * Register the `recent_apportionments` tool.
 */
export function registerRecentApportionments(
  server: McpServer,
  { siteOrigin }: McpToolContext
): void {
  server.registerTool(
    'recent_apportionments',
    {
      title: 'Recent apportionments',
      description:
        'The most recently approved apportionments and spend plans, newest first, optionally for one agency (and bureau). For other filters, use search_apportionments with approvedStart.',
      inputSchema: z.object({
        limit: z.number().int().min(1).max(maxLimit).optional(),
        agencyId: z
          .string()
          .max(200)
          .optional()
          .describe('Agency id as used in OpenOMB URLs, e.g. "department-of-homeland-security".'),
        bureauId: z
          .string()
          .max(200)
          .optional()
          .describe('Bureau id as used in OpenOMB URLs; requires agencyId.')
      }),
      annotations: { readOnlyHint: true, openWorldHint: false }
    },
    async ({ limit, agencyId, bureauId }) => {
      // Checked here because the query throws on this combination
      if (bureauId && !agencyId) {
        return toolResult('bureauId requires agencyId.', { files: [] });
      }

      const files = await mRecentlyApprovedWithTafs(limit ?? defaultLimit, {
        agencyId,
        bureauId
      });
      const results = files.map((file) => summarizeFile(file, siteOrigin));
      return toolResult(`${results.length} most recently approved files.`, { files: results });
    }
  );
}
