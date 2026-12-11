/**
 * MCP tool: OMB officials who approve apportionments.
 * @module
 */
import * as z from 'zod';
import { mApprovers } from '$queries/files';
import { approverWebUrl, isoOrNull } from '../format';
import { registerReadOnlyTool } from '../register';

import type { McpServer } from '@modelcontextprotocol/server';
import type { McpToolContext } from '../server';

/**
 * Register the `list_approvers` tool.
 */
export function registerListApprovers(server: McpServer, { siteOrigin }: McpToolContext): void {
  registerReadOnlyTool(
    server,
    'list_approvers',
    {
      title: 'List approvers',
      description:
        'The OMB officials (by title) who have approved apportionments, with how many files each approved and their most recent approval, most active first. Use an approver id with search_apportionments (approver) to find what they approved.',
      inputSchema: z.object({
        query: z
          .string()
          .max(100)
          .optional()
          .describe('Part of an approver title to filter by, e.g. "Deputy Director".')
      })
    },
    async ({ query }) => {
      const needle = query?.trim().toLowerCase();
      const approvers = (await mApprovers())
        .filter((a) => !needle || (a.approverTitle ?? '').toLowerCase().includes(needle))
        .map((a) => ({
          approverId: a.approverTitleId,
          title: a.approverTitle,
          fileCount: a.fileCount,
          latestApproval: isoOrNull(a.latestApprovalTimestamp),
          webUrl: a.approverTitleId ? approverWebUrl(siteOrigin, a.approverTitleId) : null
        }));

      return {
        summary: `${approvers.length} approver${approvers.length === 1 ? '' : 's'}${needle ? ` matching "${query}"` : ''}.`,
        data: { approvers }
      };
    }
  );
}
