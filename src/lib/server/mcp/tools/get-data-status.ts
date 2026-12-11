/**
 * MCP tool: how current OpenOMB's data is.
 * @module
 */
import * as z from 'zod';
import { dataStatus } from '$server/data-status';
import { registerReadOnlyTool } from '../register';

import type { McpServer } from '@modelcontextprotocol/server';

/**
 * Register the `get_data_status` tool.
 */
export function registerGetDataStatus(server: McpServer): void {
  registerReadOnlyTool(
    server,
    'get_data_status',
    {
      title: 'Data status',
      description:
        'When OpenOMB last collected data from OMB, when it next expects to update (nextExpectedUpdate), and dataset counts. Data changes at most once a day, so results from any tool can be reused until nextExpectedUpdate. Call this once at the start rather than repeatedly.',
      inputSchema: z.object({})
    },
    async () => {
      const status = await dataStatus();
      return {
        summary: `Data last updated ${status.lastUpdated ?? 'unknown'}; results can be reused until ${status.nextExpectedUpdate}.`,
        data: { status }
      };
    }
  );
}
