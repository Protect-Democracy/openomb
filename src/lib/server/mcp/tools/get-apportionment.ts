/**
 * MCP tool: one apportionment file's details.
 * @module
 */
import * as z from 'zod';
import { omit } from 'lodash-es';
import { mFileDetails } from '$queries/files';
import { fileWebUrl, summarizeFile, toolError } from '../format';
import { registerReadOnlyTool } from '../register';
import { fileIdSchema } from '../schemas';

import type { McpServer } from '@modelcontextprotocol/server';
import type { McpToolContext } from '../server';
import type { FileDetailsTafs } from '$queries/files';

// Parts of a file that can be included, as in the API's `include` parameter
const fileParts = ['tafs', 'lines', 'footnotes'] as const;

/**
 * Compact TAFS (account schedule) details.  Line amounts are only included
 * when asked for, since they are the bulk of a file's data.
 */
function summarizeTafs(
  tafs: FileDetailsTafs,
  siteOrigin: string,
  fileId: string,
  includeLines: boolean
) {
  return {
    tafs: tafs.tafsFormattedId ?? tafs.tafsId,
    account: tafs.accountTitle,
    agency: tafs.budgetAgencyTitle,
    bureau: tafs.budgetBureauTitle,
    fiscalYear: tafs.fiscalYear,
    iteration: tafs.iteration,
    iterationDescription: tafs.iterationDescription,
    // Other iterations of this TAFS in the same fiscal year, so the model
    // can point users to how the apportionment changed over time.
    iterations: tafs.iterations.map((i) => ({
      iteration: i.iteration,
      fileId: i.fileId,
      approvedAt: i.approvalTimestamp?.toISOString() ?? null,
      webUrl: i.fileId ? fileWebUrl(siteOrigin, i.fileId) : null
    })),
    webUrl: tafs.tafsTableId
      ? `${fileWebUrl(siteOrigin, fileId)}#tafs_${encodeURIComponent(tafs.tafsTableId)}`
      : fileWebUrl(siteOrigin, fileId),
    ...(includeLines && {
      lines: tafs.lines.map((line) => ({
        lineNumber: line.lineNumber,
        lineSplit: line.lineSplit || null,
        description: line.lineDescription,
        approvedAmount: line.approvedAmount,
        footnotes: line.footnotes.map((f) => f.footnoteNumber).filter(Boolean)
      }))
    })
  };
}

/**
 * Register the `get_apportionment` tool.
 */
export function registerGetApportionment(server: McpServer, { siteOrigin }: McpToolContext): void {
  registerReadOnlyTool(
    server,
    'get_apportionment',
    {
      title: 'Get apportionment',
      description:
        'Details for one apportionment file: approval info, each TAFS (account schedule) with its iteration and links to other iterations in the same fiscal year, and all footnotes. Add "lines" to include only when line-level dollar amounts are needed. To see what changed from the previous iteration, use get_apportionment_changes instead.',
      inputSchema: z.object({
        fileId: fileIdSchema,
        include: z
          .array(z.enum(fileParts))
          .max(fileParts.length)
          .default(['tafs', 'footnotes'])
          .describe(
            'Parts to include besides the file summary: "tafs" (each account schedule and its iterations), "lines" (line numbers, descriptions, and approved dollar amounts; includes tafs), "footnotes". Use [] for the summary only.'
          )
      })
    },
    async ({ fileId, include }) => {
      const file = await mFileDetails(fileId);
      if (!file) {
        return toolError(`No apportionment file found with id "${fileId}".`);
      }

      // Accounts are covered in full by `tafs` when it is included
      const withTafs = include.includes('tafs') || include.includes('lines');
      const fileSummary = summarizeFile(file, siteOrigin);
      const summary = withTafs ? omit(fileSummary, 'accounts') : fileSummary;
      return {
        summary: `Apportionment file ${file.fileId}: ${summary.title ?? 'untitled'}.`,
        data: {
          file: {
            ...summary,
            fundsProvidedBy: file.fundsProvidedByParsed,
            ...(withTafs && {
              tafs: file.tafs.map((t) =>
                summarizeTafs(t, siteOrigin, file.fileId, include.includes('lines'))
              )
            }),
            ...(include.includes('footnotes') && {
              footnotes: file.footnotes.map((f) => ({
                footnoteNumber: f.footnoteNumber,
                text: f.footnoteText ?? ''
              }))
            })
          }
        }
      };
    }
  );
}
