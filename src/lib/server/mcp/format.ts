/**
 * Shapes query results into compact, citable results for MCP tools.
 *
 * MCP results end up in an AI model's context window, so these helpers keep
 * only the fields useful for answering questions and always attach links
 * (`webUrl` to the OpenOMB page, `sourceUrl` to the OMB original) so users
 * can verify what the model tells them.
 * @module
 */
import { createHash } from 'node:crypto';
import { formatFileTitle } from '$lib/formatters';
import { mcpBetaNotice } from '$lib/content/mcp';
import { dataFreshness } from '$server/data-status';

import type { CallToolResult } from '@modelcontextprotocol/server';
import type { filesSelect } from '$schema/files';
import type { tafsSelect } from '$schema/tafs';

/**
 * The file fields used for a summary; satisfied by file rows from any of the
 * file queries (search, recent, details).
 */
export type SummarizableFile = Pick<
  filesSelect,
  | 'fileId'
  | 'fileName'
  | 'fileType'
  | 'fiscalYear'
  | 'approvalTimestamp'
  | 'approverTitle'
  | 'approverTitleId'
  | 'folder'
  | 'budgetAgencyTitle'
  | 'budgetBureauTitle'
  | 'excelUrl'
  | 'pdfUrl'
  | 'sourceUrl'
> & {
  tafs?: Pick<
    tafsSelect,
    | 'tafsId'
    | 'tafsFormattedId'
    | 'iteration'
    | 'accountTitle'
    | 'budgetAgencyTitle'
    | 'budgetBureauTitle'
  >[];
};

export type SourceFormat = 'json' | 'pdf' | 'excel';

// Keep long lists from flooding the model's context; the webUrl has the rest
const maxAccountsInSummary = 15;

/**
 * Unique, non-empty values in their original order.
 */
function uniqueValues(values: (string | null | undefined)[]): string[] {
  return [...new Set(values.filter((v): v is string => !!v))];
}

/**
 * Format of an OMB source file, from its URL's extension.  Standard
 * apportionments are collected from OMB's JSON files; letter apportionments
 * and spend plans from PDFs.
 *
 * @param url - Source file URL.
 */
export function sourceFormat(url?: string | null): SourceFormat | null {
  if (!url) {
    return null;
  }

  let path: string;
  try {
    path = new URL(url).pathname.toLowerCase();
  } catch {
    return null;
  }

  if (path.endsWith('.json')) {
    return 'json';
  }
  if (path.endsWith('.pdf')) {
    return 'pdf';
  }
  if (path.endsWith('.xlsx') || path.endsWith('.xls')) {
    return 'excel';
  }
  return null;
}

/**
 * URL of a file's page on the site.
 *
 * @param siteOrigin - Origin of the site, e.g. `https://openomb.org`.
 * @param fileId - File id.
 */
export function fileWebUrl(siteOrigin: string, fileId: string): string {
  return new URL(`/file/${encodeURIComponent(fileId)}`, siteOrigin).toString();
}

/**
 * A timestamp as ISO text, or null.  Aggregates such as `max()` over a
 * subquery can come back from the driver as strings rather than Dates.
 */
export function isoOrNull(value: Date | string | null | undefined): string | null {
  if (!value) {
    return null;
  }
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/**
 * URL of an agency, bureau, or account page on the site, depending on which
 * ids are given.
 *
 * @param siteOrigin - Origin of the site.
 * @param ids - Agency id, then optionally bureau and account ids.
 */
export function agencyWebUrl(
  siteOrigin: string,
  { agencyId, bureauId, accountId }: { agencyId: string; bureauId?: string; accountId?: string }
): string {
  let path = `/agency/${encodeURIComponent(agencyId)}`;
  if (bureauId) {
    path += `/bureau/${encodeURIComponent(bureauId)}`;
    if (accountId) {
      path += `/account/${encodeURIComponent(accountId)}`;
    }
  }
  return new URL(path, siteOrigin).toString();
}

/**
 * URL of an approver's page on the site.
 */
export function approverWebUrl(siteOrigin: string, approverId: string): string {
  return new URL(`/approver/${encodeURIComponent(approverId)}`, siteOrigin).toString();
}

/**
 * Links to the OMB source file OpenOMB collected (JSON for standard
 * apportionments, PDF otherwise), so it can be used to check whether an
 * issue is in OMB's data or in OpenOMB's processing.
 */
export function sourceLinks(file: Pick<filesSelect, 'sourceUrl' | 'pdfUrl' | 'excelUrl'>) {
  const sourceUrl = file.sourceUrl || file.pdfUrl || null;
  return {
    sourceUrl,
    sourceFormat: sourceFormat(sourceUrl),
    excelUrl: file.excelUrl ?? null
  };
}

/**
 * Summarize a file row for MCP output.
 *
 * @param file - File row from a file query.
 * @param siteOrigin - Origin used to build `webUrl`.
 */
export function summarizeFile(file: SummarizableFile, siteOrigin: string) {
  const tafs = file.tafs || [];

  return {
    fileId: file.fileId,
    // Same title logic as the website, so the model and the page agree
    title: formatFileTitle(file),
    fileType: file.fileType,
    fiscalYear: file.fiscalYear,
    approvedAt: file.approvalTimestamp?.toISOString() ?? null,
    approvedBy: file.approverTitle,
    // Usable directly as the search_apportionments `approver` filter
    approverId: file.approverTitleId,
    agencies: uniqueValues([
      ...tafs.map((t) => [t.budgetAgencyTitle, t.budgetBureauTitle].filter(Boolean).join(' / ')),
      [file.budgetAgencyTitle, file.budgetBureauTitle].filter(Boolean).join(' / '),
      // Without TAFS (e.g. some letter apportionments), the OMB folder is the
      // best available indication of the agency.
      tafs.length ? undefined : file.folder
    ]),
    accounts: tafs.slice(0, maxAccountsInSummary).map((t) => ({
      account: t.accountTitle,
      tafs: t.tafsFormattedId ?? t.tafsId,
      iteration: t.iteration
    })),
    webUrl: fileWebUrl(siteOrigin, file.fileId),
    ...sourceLinks(file)
  };
}

export type FileSummary = ReturnType<typeof summarizeFile>;

/**
 * JSON with object keys sorted at every level, so equal values always give
 * the same string regardless of key order.
 */
export function stableStringify(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(
          Object.entries(v as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b))
        )
      : v
  );
}

/**
 * Caching details attached to every successful tool result, so assistants
 * that can write files can save results and reuse them instead of calling
 * again (see the instructions in `$lib/content/mcp`).
 *
 * The assistant can't know `key` before calling, so `tool` and `args` (in a
 * stable key order, without undefined values) are included for it to record
 * in its own index and match future calls against.
 */
export interface ToolCacheInfo {
  /** Short, filename-safe id for this tool + arguments + data version. */
  key: string;
  tool: string;
  args: unknown;
  /** When the data was last updated (ISO), or null. */
  dataAsOf: string | null;
  /** Results can be reused until this time (ISO). */
  validUntil: string;
}

/**
 * Build the cache details for a tool call.
 *
 * @param tool - Tool name.
 * @param args - Parsed tool arguments.
 */
export async function toolCacheInfo(tool: string, args: unknown): Promise<ToolCacheInfo> {
  const { lastUpdated, nextExpectedUpdate } = await dataFreshness();
  // Round trip drops undefined values, so omitted and undefined args match
  const normalizedArgs = JSON.parse(stableStringify(args ?? {})) as unknown;
  const key = createHash('sha256')
    .update(`${tool}:${stableStringify(normalizedArgs)}:${lastUpdated ?? ''}`)
    .digest('hex')
    .slice(0, 16);

  return {
    key,
    tool,
    args: normalizedArgs,
    dataAsOf: lastUpdated,
    validUntil: nextExpectedUpdate
  };
}

/**
 * Successful tool result: a short human-readable summary plus the data,
 * always carrying the beta notice (and cache details when given).  The data
 * is included both as `structuredContent` and as JSON text, since many
 * clients only show text.
 *
 * @param summary - One or two sentences describing the result.
 * @param data - Result data (must be JSON serializable).
 * @param cache - Cache details from `toolCacheInfo()`.
 */
export function toolResult(
  summary: string,
  data: Record<string, unknown>,
  cache?: ToolCacheInfo
): CallToolResult {
  const structuredContent = { notice: mcpBetaNotice, ...data, ...(cache && { cache }) };
  return {
    content: [
      {
        type: 'text',
        text: `${summary}\n\nBeta: verify against the linked webUrl/sourceUrl.\n\n${JSON.stringify(structuredContent)}`
      }
    ],
    structuredContent
  };
}

/**
 * Error tool result.  Expected problems (e.g. file not found) are returned,
 * not thrown, so the model can see what went wrong and adjust, per the MCP
 * spec.
 *
 * @param message - What went wrong, phrased for the model.
 */
export function toolError(message: string): CallToolResult {
  return {
    isError: true,
    content: [{ type: 'text', text: message }]
  };
}
