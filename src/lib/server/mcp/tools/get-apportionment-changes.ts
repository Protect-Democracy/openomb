/**
 * MCP tool: what changed in an apportionment since the previous iteration.
 * @module
 */
import * as z from 'zod';
import { iterationChangeParts } from '$lib/iterations';
import { iterationChanges } from '$queries/files';
import { fileWebUrl, isoOrNull, toolError } from '../format';
import { registerReadOnlyTool } from '../register';
import { fileIdSchema } from '../schemas';

import type { McpServer } from '@modelcontextprotocol/server';
import type { McpToolContext } from '../server';

// Most TAFS have a few dozen lines; cap to protect the context window
const maxLines = 100;
const maxFootnotes = 50;

/**
 * Register the `get_apportionment_changes` tool.
 */
export function registerGetApportionmentChanges(
  server: McpServer,
  { siteOrigin }: McpToolContext
): void {
  registerReadOnlyTool(
    server,
    'get_apportionment_changes',
    {
      title: 'Get apportionment changes',
      description:
        "What changed in each TAFS (account schedule) of an apportionment file since its previous iteration: line amounts (added, removed, or changed, with the dollar change) and footnotes (added, removed, or reworded). Matches the change column on the file's OpenOMB page. The previous iteration may be in another file (previous.fileId); call this again with that id to step further back, stopping once you have what the question needs. lines and footnotes are null when there is no previous iteration.",
      inputSchema: z.object({
        fileId: fileIdSchema,
        tafsId: z
          .string()
          .max(100)
          .optional()
          .describe('Only this TAFS, by id or as shown (e.g. "070-0613 2025/2029").'),
        include: z
          .array(z.enum(iterationChangeParts))
          .min(1)
          .max(iterationChangeParts.length)
          .default([...iterationChangeParts])
          .describe('Which changes to include: "lines", "footnotes", or both (the default).'),
        includeUnchanged: z
          .boolean()
          .default(false)
          .describe('Also list unchanged lines and footnotes. Usually not needed.')
      })
    },
    async ({ fileId, tafsId, include, includeUnchanged }) => {
      const changes = await iterationChanges(fileId, { tafsId, include, includeUnchanged });
      if (!changes) {
        return toolError(`No apportionment file found with id "${fileId}".`);
      }
      if (!changes.tafs.length) {
        return toolError(`No TAFS "${tafsId}" in apportionment file ${fileId}.`);
      }

      const tafs = changes.tafs.map(({ lines, footnotes, previous, ...t }) => ({
        tafs: t.tafsFormattedId ?? t.tafsId,
        tafsId: t.tafsId,
        account: t.accountTitle,
        fiscalYear: t.fiscalYear,
        iteration: t.iteration,
        webUrl: t.tafsTableId
          ? `${fileWebUrl(siteOrigin, fileId)}#tafs_${encodeURIComponent(t.tafsTableId)}`
          : fileWebUrl(siteOrigin, fileId),
        previous: previous && {
          fileId: previous.fileId,
          iteration: previous.iteration,
          approvedAt: isoOrNull(previous.approvalTimestamp),
          webUrl: previous.fileId ? fileWebUrl(siteOrigin, previous.fileId) : null
        },
        summary: t.summary,
        ...(lines !== undefined && { lines: lines && lines.slice(0, maxLines) }),
        ...(footnotes !== undefined && {
          footnotes: footnotes && footnotes.slice(0, maxFootnotes)
        }),
        truncated: (lines?.length ?? 0) > maxLines || (footnotes?.length ?? 0) > maxFootnotes
      }));

      const changed = tafs.filter((t) => t.summary).length;
      return {
        summary: `Changes for ${tafs.length} TAFS in apportionment file ${fileId}${changed < tafs.length ? ` (${tafs.length - changed} with no previous iteration)` : ''}.`,
        data: { fileId, webUrl: fileWebUrl(siteOrigin, fileId), tafs }
      };
    }
  );
}
