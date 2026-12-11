/**
 * MCP tool: the raw OMB source for one file.
 *
 * OpenOMB parses OMB's original files (JSON for standard apportionments, PDF
 * for letters and spend plans).  When something in OpenOMB's data looks wrong,
 * comparing against the original tells you whether the problem is in OMB's
 * data or in OpenOMB's processing.
 * @module
 */
import * as z from 'zod';
import { fileRecord } from '$queries/files';
import { fileWebUrl, sourceLinks, toolError, toolResult } from '../format';
import { fileIdSchema } from './get-apportionment';

import type { McpServer } from '@modelcontextprotocol/server';
import type { McpToolContext } from '../server';
import type { filesSelect } from '$schema/files';

// Most source files are a few KB, but a large multi-account file could flood
// the model's context; beyond this, point to sourceUrl instead.
const maxSourceChars = 100_000;

/**
 * The raw source content, parsed when it is complete JSON.
 */
function sourceContent(raw: string): { source: unknown; truncated: boolean } {
  if (raw.length > maxSourceChars) {
    return { source: raw.slice(0, maxSourceChars), truncated: true };
  }

  try {
    return { source: JSON.parse(raw), truncated: false };
  } catch {
    // PDF text, or JSON we could not parse; return as-is
    return { source: raw, truncated: false };
  }
}

/**
 * Register the `get_apportionment_source` tool.
 */
export function registerGetApportionmentSource(
  server: McpServer,
  { siteOrigin }: McpToolContext
): void {
  server.registerTool(
    'get_apportionment_source',
    {
      title: 'Get apportionment source data',
      description:
        "OpenOMB's stored copy of the original OMB source for one file: the raw JSON for standard apportionments, or the extracted text for PDF letter apportionments and spend plans. Use this to check whether something that looks wrong (odd text, missing or strange amounts) is in OMB's original data or was introduced by OpenOMB, before reporting it as an OpenOMB problem. sourceUrl is the original on OMB's website.",
      inputSchema: z.object({ fileId: fileIdSchema }),
      annotations: { readOnlyHint: true, openWorldHint: false }
    },
    async ({ fileId }) => {
      // Not memoized: a single primary key lookup, and the source can be
      // large, so it is not worth holding in the shared cache.
      const file: filesSelect | null = await fileRecord(fileId);
      if (!file) {
        return toolError(`No apportionment file found with id "${fileId}".`);
      }

      const base = {
        fileId: file.fileId,
        webUrl: fileWebUrl(siteOrigin, file.fileId),
        ...sourceLinks(file)
      };

      const raw = file.sourceData || file.sourceText || '';
      if (!raw) {
        return toolResult(
          `No stored source content for file ${file.fileId}; see sourceUrl for OMB's original.`,
          { ...base, source: null, truncated: false }
        );
      }

      const { source, truncated } = sourceContent(raw);
      const kind = file.sourceData ? 'raw OMB JSON' : 'text extracted from the OMB PDF';
      return toolResult(
        `Stored ${kind} for file ${file.fileId}${truncated ? ` (truncated to ${maxSourceChars} characters; see sourceUrl for the full file)` : ''}. This is OMB's data as collected, before OpenOMB processing.`,
        { ...base, sourceKind: file.sourceData ? 'json' : 'pdf-text', source, truncated }
      );
    }
  );
}
