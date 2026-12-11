/**
 * MCP tool: one apportionment file's details.
 * @module
 */
import * as z from 'zod';
import { omit } from 'lodash-es';
import { mFileDetails } from '$queries/files';
import { fileWebUrl, summarizeFile, toolError, toolResult } from '../format';

import type { McpServer } from '@modelcontextprotocol/server';
import type { McpToolContext } from '../server';
import type { FileDetailsTafs } from '$queries/files';

/** Shared file id validation for tools that take a file id. */
export const fileIdSchema = z
  .string()
  .regex(/^[a-zA-Z0-9_-]{1,100}$/, 'Invalid file id')
  .describe('OpenOMB file id, e.g. from a search result or an openomb.org/file/<fileId> URL.');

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
  server.registerTool(
    'get_apportionment',
    {
      title: 'Get apportionment',
      description:
        'Details for one apportionment file: approval info, each TAFS (account schedule) with its iteration and links to other iterations in the same fiscal year, and all footnotes. Set includeLines only when line-level dollar amounts are needed.',
      inputSchema: z.object({
        fileId: fileIdSchema,
        includeLines: z
          .boolean()
          .optional()
          .describe('Include line numbers, descriptions, and approved dollar amounts.')
      }),
      annotations: { readOnlyHint: true, openWorldHint: false }
    },
    async ({ fileId, includeLines }) => {
      const file = await mFileDetails(fileId);
      if (!file) {
        return toolError(`No apportionment file found with id "${fileId}".`);
      }

      // Accounts are covered in full by `tafs` below
      const summary = omit(summarizeFile(file, siteOrigin), 'accounts');
      return toolResult(`Apportionment file ${file.fileId}: ${summary.title ?? 'untitled'}.`, {
        file: {
          ...summary,
          fundsProvidedBy: file.fundsProvidedByParsed,
          tafs: file.tafs.map((t) =>
            summarizeTafs(t, siteOrigin, file.fileId, includeLines === true)
          ),
          footnotes: file.footnotes.map((f) => ({
            footnoteNumber: f.footnoteNumber,
            text: f.footnoteText ?? ''
          }))
        }
      });
    }
  );
}
