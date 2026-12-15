/**
 * MCP tool: browse agencies, their bureaus, and bureaus' accounts, mainly to
 * find the ids other tools filter by.
 * @module
 */
import * as z from 'zod';
import { mAgencies, mAgencyDetails, mBureauDetails, mBureausByAgency } from '$queries/agencies';
import { mAccountsByBureau } from '$queries/tafs';
import { agencyWebUrl, isoOrNull, toolError } from '../format';
import { registerReadOnlyTool } from '../register';
import { agencyIdSchema, bureauIdSchema } from '../schemas';

import type { McpServer } from '@modelcontextprotocol/server';
import type { McpToolContext } from '../server';

// Large agencies have a few hundred accounts; cap to protect the context window
const maxRows = 200;

interface BrowseRow {
  id: string | null;
  title: string | null;
  [key: string]: unknown;
}

/**
 * Filter rows by a case-insensitive title substring, then cap them.
 */
function filterRows<TRow extends BrowseRow>(rows: TRow[], query?: string) {
  const needle = query?.trim().toLowerCase();
  const matched = needle
    ? rows.filter((row) => (row.title ?? '').toLowerCase().includes(needle))
    : rows;
  return { rows: matched.slice(0, maxRows), total: matched.length };
}

/**
 * Register the `browse_agencies` tool.
 */
export function registerBrowseAgencies(server: McpServer, { siteOrigin }: McpToolContext): void {
  registerReadOnlyTool(
    server,
    'browse_agencies',
    {
      title: 'Browse agencies, bureaus, and accounts',
      description:
        'Navigate OMB\'s budget structure to find the ids other tools use. With no ids, lists agencies; with agencyId, lists that agency\'s bureaus; with agencyId and bureauId, lists that bureau\'s accounts. Use `query` to filter by part of a title (e.g. "homeland" or "disaster"). Each row has a fileCount and the OpenOMB page (webUrl).',
      inputSchema: z.object({
        agencyId: agencyIdSchema.optional(),
        bureauId: bureauIdSchema.optional().describe('Bureau id; requires agencyId.'),
        query: z.string().max(100).optional().describe('Part of a title to filter by.')
      })
    },
    async ({ agencyId, bureauId, query }) => {
      if (bureauId && !agencyId) {
        return toolError('bureauId requires agencyId.');
      }

      // Accounts of a bureau
      if (agencyId && bureauId) {
        const bureau = await mBureauDetails(agencyId, bureauId);
        if (!bureau) {
          return toolError(
            `No bureau "${bureauId}" found in agency "${agencyId}". Call browse_agencies with just the agencyId to list its bureaus.`
          );
        }
        const accounts = (await mAccountsByBureau(agencyId, bureauId)).map((a) => ({
          id: a.accountTitleId,
          title: a.accountTitle,
          fileCount: a.fileCount,
          webUrl: a.accountTitleId
            ? agencyWebUrl(siteOrigin, { agencyId, bureauId, accountId: a.accountTitleId })
            : null
        }));
        const { rows, total } = filterRows(accounts, query);
        return {
          summary: `${total} account${total === 1 ? '' : 's'} in ${bureau.budgetBureauTitle} (${bureau.budgetAgencyTitle}). Use get_account for an account's TAFS and approval history.`,
          data: {
            level: 'accounts',
            agencyId,
            bureauId,
            bureau: bureau.budgetBureauTitle,
            agency: bureau.budgetAgencyTitle,
            webUrl: agencyWebUrl(siteOrigin, { agencyId, bureauId }),
            accounts: rows,
            total,
            truncated: total > rows.length
          }
        };
      }

      // Bureaus of an agency
      if (agencyId) {
        const agency = await mAgencyDetails(agencyId);
        if (!agency) {
          return toolError(
            `No agency "${agencyId}" found. Call browse_agencies with no ids (optionally with a query) to list agencies.`
          );
        }
        const bureaus = (await mBureausByAgency(agencyId)).map((b) => ({
          id: b.budgetBureauTitleId,
          title: b.budgetBureauTitle,
          fileCount: b.fileCount,
          webUrl: b.budgetBureauTitleId
            ? agencyWebUrl(siteOrigin, { agencyId, bureauId: b.budgetBureauTitleId })
            : null
        }));
        const { rows, total } = filterRows(bureaus, query);
        return {
          summary: `${total} bureau${total === 1 ? '' : 's'} in ${agency.budgetAgencyTitle}.`,
          data: {
            level: 'bureaus',
            agencyId,
            agency: agency.budgetAgencyTitle,
            webUrl: agencyWebUrl(siteOrigin, { agencyId }),
            bureaus: rows,
            total,
            truncated: total > rows.length
          }
        };
      }

      // All agencies
      const agencies = (await mAgencies('names')).map((a) => ({
        id: a.budgetAgencyTitleId,
        title: a.budgetAgencyTitle,
        fileCount: a.fileCount,
        latestApproval: isoOrNull(a.latestApprovalTimestamp),
        webUrl: a.budgetAgencyTitleId
          ? agencyWebUrl(siteOrigin, { agencyId: a.budgetAgencyTitleId })
          : null
      }));
      const { rows, total } = filterRows(agencies, query);
      return {
        summary: `${total} agenc${total === 1 ? 'y' : 'ies'}${query ? ` matching "${query}"` : ''}.`,
        data: { level: 'agencies', agencies: rows, total, truncated: total > rows.length }
      };
    }
  );
}
