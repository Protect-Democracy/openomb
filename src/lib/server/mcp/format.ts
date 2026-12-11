/**
 * Shapes query results into compact, citable results for MCP tools.
 *
 * MCP results end up in an AI model's context window, so these helpers keep
 * only the fields useful for answering questions and always attach links
 * (`webUrl` to the OpenOMB page, `sourceUrl` to the OMB original) so users
 * can verify what the model tells them.
 * @module
 */
import { formatFileTitle } from '$lib/formatters';
import { mcpBetaNotice } from '$lib/content/mcp';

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
 * Successful tool result: a short human-readable summary plus the data,
 * always carrying the beta notice.  The data is included both as
 * `structuredContent` and as JSON text, since many clients only show text.
 *
 * @param summary - One or two sentences describing the result.
 * @param data - Result data (must be JSON serializable).
 */
export function toolResult(summary: string, data: Record<string, unknown>): CallToolResult {
  const structuredContent = { notice: mcpBetaNotice, ...data };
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
