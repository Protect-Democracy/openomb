/**
 * MCP tool: accounts that first appeared in the data recently.
 * @module
 */
import * as z from 'zod';
import { newAccountsDefaultDays, parseNewAccountsSince } from '$lib/accounts';
import { newAccounts } from '$queries/tafs';
import { agencyWebUrl, fileWebUrl, toolError } from '../format';
import { registerReadOnlyTool } from '../register';
import { agencyIdSchema, bureauIdSchema, dateSchema } from '../schemas';

import type { AccountRef } from '$lib/accounts';
import type { McpServer } from '@modelcontextprotocol/server';
import type { McpToolContext } from '../server';

/**
 * Register the `find_new_accounts` tool.
 */
export function registerFindNewAccounts(server: McpServer, { siteOrigin }: McpToolContext): void {
  const accountUrl = (a: AccountRef) =>
    agencyWebUrl(siteOrigin, {
      agencyId: a.agencyId,
      bureauId: a.bureauId,
      accountId: a.accountId
    });

  registerReadOnlyTool(
    server,
    'find_new_accounts',
    {
      title: 'Find new accounts',
      description:
        'Accounts first approved on or after a date, most recent first. "New" means the account\'s first appearance in OpenOMB\'s data, not necessarily that it was newly created by law. Dates before the baseline (one year after the data starts) are moved up to it, because in the first year every account appears for the first time. possiblyRenamedFrom is set when an earlier account had the same Treasury account code, so the account may have been renamed or moved rather than created.',
      inputSchema: z.object({
        since: dateSchema
          .optional()
          .describe(
            `Earliest first approval, YYYY-MM-DD. Defaults to ${newAccountsDefaultDays} days ago.`
          ),
        agencyId: agencyIdSchema.optional(),
        bureauId: bureauIdSchema.optional().describe('Bureau id; requires agencyId.'),
        limit: z.number().int().min(1).max(50).default(25).describe('Maximum accounts to return.')
      })
    },
    async ({ since, agencyId, bureauId, limit }) => {
      if (bureauId && !agencyId) {
        return toolError('bureauId requires agencyId.');
      }
      const sinceDate = parseNewAccountsSince(since);
      if (!sinceDate) {
        return toolError('since must be a valid date, YYYY-MM-DD.');
      }

      const found = await newAccounts({
        since: sinceDate,
        agencyId,
        bureauId
      });
      const accounts = found.accounts.slice(0, limit).map((account) => ({
        ...account,
        webUrl: accountUrl(account),
        firstFileUrl: account.firstFileId ? fileWebUrl(siteOrigin, account.firstFileId) : null,
        possiblyRenamedFrom: account.possiblyRenamedFrom
          ? { ...account.possiblyRenamedFrom, webUrl: accountUrl(account.possiblyRenamedFrom) }
          : null
      }));

      const sinceDay = found.since?.slice(0, 10) ?? since;
      return {
        summary: `${found.accounts.length} account${found.accounts.length === 1 ? '' : 's'} first approved since ${sinceDay}${accounts.length < found.accounts.length ? ` (showing ${accounts.length})` : ''}.`,
        data: {
          since: found.since,
          baseline: found.baseline,
          total: found.accounts.length,
          truncated: accounts.length < found.accounts.length,
          accounts
        }
      };
    }
  );
}
