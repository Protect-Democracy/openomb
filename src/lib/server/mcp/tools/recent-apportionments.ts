/**
 * MCP tool: most recently approved apportionments.
 * @module
 */
import * as z from 'zod';
import { mRecentlyApprovedWithTafs } from '$queries/files';
import { summarizeFile, toolError } from '../format';
import { registerReadOnlyTool } from '../register';
import { agencyIdSchema, bureauIdSchema } from '../schemas';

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
  registerReadOnlyTool(
    server,
    'recent_apportionments',
    {
      title: 'Recent apportionments',
      description:
        'The most recently approved apportionments and spend plans, newest first, optionally for one agency (and bureau). For other filters, use search_apportionments with approvedStart.',
      inputSchema: z.object({
        limit: z.number().int().min(1).max(maxLimit).optional(),
        agencyId: agencyIdSchema.optional(),
        bureauId: bureauIdSchema.optional().describe('Bureau id; requires agencyId.')
      })
    },
    async ({ limit, agencyId, bureauId }) => {
      // Checked here because the query throws on this combination
      if (bureauId && !agencyId) {
        return toolError('bureauId requires agencyId.');
      }

      const files = await mRecentlyApprovedWithTafs(limit ?? defaultLimit, {
        agencyId,
        bureauId
      });
      const results = files.map((file) => summarizeFile(file, siteOrigin));
      return {
        summary: `${results.length} most recently approved files.`,
        data: { files: results }
      };
    }
  );
}
