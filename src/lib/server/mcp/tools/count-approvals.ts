/**
 * MCP tool: how many apportionments were approved per month.
 * @module
 */
import * as z from 'zod';
import { DateTime } from 'luxon';
import { approvalCountsByMonth } from '$queries/files';
import { toolError } from '../format';
import { registerReadOnlyTool } from '../register';
import {
  agencyIdSchema,
  approverIdSchema,
  bureauIdSchema,
  dateSchema,
  folderIdSchema
} from '../schemas';

import type { McpServer } from '@modelcontextprotocol/server';

/**
 * Register the `count_approvals` tool.
 */
export function registerCountApprovals(server: McpServer): void {
  registerReadOnlyTool(
    server,
    'count_approvals',
    {
      title: 'Count approvals',
      description:
        'Number of apportionment files OMB approved per month, with a total, optionally for one agency, bureau, approver, or OMB folder and a date range. Files without an approval date (most spend plans) are not counted. Use browse_agencies or list_approvers to find ids.',
      inputSchema: z.object({
        agencyId: agencyIdSchema.optional(),
        bureauId: bureauIdSchema.optional().describe('Bureau id; requires agencyId.'),
        approverId: approverIdSchema.optional(),
        folderId: folderIdSchema.optional(),
        startDate: dateSchema
          .optional()
          .describe('First month to count, YYYY-MM-DD (the whole month is included).'),
        endDate: dateSchema
          .optional()
          .describe('Last month to count, YYYY-MM-DD (the whole month is included).')
      })
    },
    async ({ agencyId, bureauId, approverId, folderId, startDate, endDate }) => {
      if (bureauId && !agencyId) {
        return toolError('bureauId requires agencyId.');
      }

      const counts = await approvalCountsByMonth(
        { agencyId, bureauId, approverId, folderId },
        {
          // Already validated as dates by the input schema
          startDate: startDate ? DateTime.fromISO(startDate, { zone: 'utc' }) : undefined,
          endDate: endDate ? DateTime.fromISO(endDate, { zone: 'utc' }) : undefined
        }
      );
      return {
        summary: `${counts.total} file${counts.total === 1 ? '' : 's'} approved across ${counts.months.length} month${counts.months.length === 1 ? '' : 's'}.`,
        data: counts
      };
    }
  );
}
