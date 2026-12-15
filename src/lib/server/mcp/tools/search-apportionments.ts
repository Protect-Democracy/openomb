/**
 * MCP tool: search apportionments, using the same search queries as the
 * website and the files search API.
 * @module
 */
import * as z from 'zod';
import { parseCriterion } from '$lib/searches';
import { fileSearchWithPaging } from '$queries/search';
import { summarizeFile, toolError } from '../format';
import { registerReadOnlyTool } from '../register';
import { agencyIdSchema, approverIdSchema, bureauIdSchema } from '../schemas';

import type { McpServer } from '@modelcontextprotocol/server';
import type { McpToolContext } from '../server';
import type { footnotesSelect } from '$schema/footnotes';

// Smaller than the API maximum (100) to keep results within a model's context
const maxLimit = 25;
const defaultLimit = 10;
const maxFootnoteMatches = 3;
const maxFootnoteChars = 400;

/**
 * Footnotes on a file that mention any of the search terms, so the model can
 * see why a file matched without fetching the whole file.
 */
export function matchingFootnotes(
  footnotes: Pick<footnotesSelect, 'footnoteNumber' | 'footnoteText'>[] | undefined,
  terms: string[]
) {
  const lowerTerms = terms.map((t) => t.toLowerCase());
  return (footnotes || [])
    .filter((f) => lowerTerms.some((t) => (f.footnoteText || '').toLowerCase().includes(t)))
    .slice(0, maxFootnoteMatches)
    .map((f) => {
      const text = f.footnoteText || '';
      return {
        footnoteNumber: f.footnoteNumber,
        text: text.length > maxFootnoteChars ? `${text.slice(0, maxFootnoteChars)}…` : text
      };
    });
}

/**
 * Register the `search_apportionments` tool.
 */
export function registerSearchApportionments(
  server: McpServer,
  { siteOrigin }: McpToolContext
): void {
  registerReadOnlyTool(
    server,
    'search_apportionments',
    {
      title: 'Search apportionments',
      description:
        "Search OMB apportionments and spend plans on OpenOMB. All filters are combined (AND). Returns compact summaries with links; use get_apportionment for a file's TAFS and footnotes. Prefer narrow filters and small pages over paging through many results.",
      inputSchema: z.object({
        terms: z
          .array(
            z
              .string()
              .min(2)
              .max(100)
              .regex(/^[^,]+$/, 'Terms cannot contain commas')
          )
          .max(5)
          .optional()
          .describe(
            'Keywords; every keyword must appear in the file (account, agency, or bureau titles; line descriptions; footnote text; or document text). Matching is by substring, so "hold" also matches "threshold".'
          ),
        account: z.string().max(200).optional().describe('Part of an account title.'),
        tafs: z
          .string()
          .max(50)
          .optional()
          .describe('Part of a Treasury account symbol, e.g. "070-0613" or "070-0613 2025/2029".'),
        agencyId: agencyIdSchema.optional(),
        bureauId: bureauIdSchema.optional().describe('Bureau id; requires agencyId.'),
        approver: z
          .array(approverIdSchema)
          .max(5)
          .optional()
          .describe(
            "Approver ids (from list_approvers, or a result's approverId); matches files approved by any of them."
          ),
        fiscalYears: z.array(z.number().int().min(2000).max(2100)).max(10).optional(),
        approvedStart: z.iso.date().optional().describe('Approved on or after (YYYY-MM-DD).'),
        approvedEnd: z.iso.date().optional().describe('Approved on or before (YYYY-MM-DD).'),
        lineNumbers: z
          .array(z.string().max(10))
          .max(10)
          .optional()
          .describe('Apportionment line numbers, e.g. "6001".'),
        footnoteNumbers: z
          .array(z.string().max(10))
          .max(10)
          .optional()
          .describe('Footnote number prefixes, e.g. "A1".'),
        types: z
          .array(z.enum(['spreadsheet', 'letter', 'spend']))
          .max(3)
          .optional()
          .describe('spreadsheet = standard (Excel), letter = letter (PDF), spend = spend plan.'),
        sort: z
          .enum(['approved_desc', 'approved_asc', 'account_asc', 'bureau_asc', 'agency_asc'])
          .optional()
          .describe('Default is most recently approved first.'),
        page: z.number().int().min(1).max(100).optional(),
        limit: z.number().int().min(1).max(maxLimit).optional()
      })
    },
    async (input) => {
      if (input.bureauId && !input.agencyId) {
        return toolError('bureauId requires agencyId.');
      }

      // Same criterion parsing as the website and API, so results match
      const criterion = parseCriterion({
        term: input.terms,
        account: input.account,
        tafs: input.tafs,
        agencyBureau: input.agencyId
          ? [input.agencyId, input.bureauId].filter(Boolean).join(',')
          : undefined,
        approver: input.approver,
        year: input.fiscalYears,
        approvedStart: input.approvedStart,
        approvedEnd: input.approvedEnd,
        lineNum: input.lineNumbers,
        footnoteNum: input.footnoteNumbers,
        apportionmentType: input.types
      });

      const { paging, files } = await fileSearchWithPaging(criterion, {
        page: input.page ?? 1,
        size: input.limit ?? defaultLimit,
        // "approved_desc" is the default ordering, so it is not passed
        sort: input.sort === 'approved_desc' ? undefined : input.sort
      });

      const results = files.map((file) => ({
        ...summarizeFile(file, siteOrigin),
        ...(input.terms?.length && {
          matchingFootnotes: matchingFootnotes(
            'footnotes' in file ? file.footnotes : undefined,
            input.terms
          )
        })
      }));

      return {
        summary: `${paging.count} matching file${paging.count === 1 ? '' : 's'}; showing page ${paging.page} of ${Math.max(paging.pages, 1)} (${results.length} files).`,
        data: { paging, files: results }
      };
    }
  );
}
