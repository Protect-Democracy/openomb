/**
 * MCP tool: one account's TAFS and approval history.
 * @module
 */
import * as z from 'zod';
import { groupTafsByAccount } from '$lib/accounts';
import { mAccountDetails, mTafsByAccount } from '$queries/tafs';
import { agencyWebUrl, fileWebUrl, toolError } from '../format';
import { registerReadOnlyTool } from '../register';
import { accountIdSchema, agencyIdSchema, bureauIdSchema } from '../schemas';

import type { McpServer } from '@modelcontextprotocol/server';
import type { McpToolContext } from '../server';

// Iterations per TAFS per fiscal year are usually a handful; keep the latest
// if there are ever more than this.
const maxIterationsPerYear = 50;

/**
 * Register the `get_account` tool.
 */
export function registerGetAccount(server: McpServer, { siteOrigin }: McpToolContext): void {
  registerReadOnlyTool(
    server,
    'get_account',
    {
      title: 'Get account',
      description:
        "One account's history on OpenOMB: its Treasury account symbols (TAFS) by fiscal year, each apportionment iteration with its file and approval date, and when the account was first and last approved in OpenOMB's data (FY2022 onward). Find the ids with browse_agencies. Use get_apportionment or get_apportionment_changes on an iteration's fileId for details.",
      inputSchema: z.object({
        agencyId: agencyIdSchema,
        bureauId: bureauIdSchema,
        accountId: accountIdSchema,
        fiscalYear: z
          .number()
          .int()
          .min(2000)
          .max(2100)
          .optional()
          .describe('Only include this fiscal year.')
      })
    },
    async ({ agencyId, bureauId, accountId, fiscalYear }) => {
      const account = await mAccountDetails(agencyId, bureauId, accountId);
      if (!account) {
        return toolError(
          `No account "${accountId}" found in bureau "${bureauId}" of agency "${agencyId}". Use browse_agencies with the agencyId and bureauId to list its accounts.`
        );
      }

      const grouped = groupTafsByAccount(await mTafsByAccount(agencyId, bureauId, accountId), {
        fiscalYear
      });

      let truncated = false;
      const tafs = grouped.tafs.map((t) => ({
        tafsId: t.tafsId,
        tafs: t.tafsFormattedId ?? t.tafsId,
        fiscalYears: t.fiscalYears.map((year) => {
          truncated ||= year.iterations.length > maxIterationsPerYear;
          return {
            fiscalYear: year.fiscalYear,
            iterationCount: year.iterations.length,
            iterations: year.iterations
              .slice(-maxIterationsPerYear)
              .map((i) => ({ ...i, webUrl: i.fileId ? fileWebUrl(siteOrigin, i.fileId) : null }))
          };
        })
      }));

      return {
        summary: `${account.accountTitle}: ${tafs.length} TAFS${fiscalYear ? ` in FY${fiscalYear}` : ''}, first approved ${grouped.firstApproved ?? 'unknown'}, last approved ${grouped.lastApproved ?? 'unknown'}.`,
        data: {
          account: {
            accountId: account.accountTitleId,
            title: account.accountTitle,
            bureau: account.bureau.budgetBureauTitle,
            agency: account.bureau.budgetAgencyTitle,
            fileCount: account.fileCount,
            firstApproved: grouped.firstApproved,
            lastApproved: grouped.lastApproved,
            webUrl: agencyWebUrl(siteOrigin, { agencyId, bureauId, accountId })
          },
          tafs,
          truncated
        }
      };
    }
  );
}
