/**
 * Helpers for unit testing MCP tools without running the MCP protocol.
 */
import type { McpServer } from '@modelcontextprotocol/server';
import type { McpToolContext } from '$server/mcp/server';
import type { filesSelect } from '$schema/files';

type ToolHandler = (args: Record<string, unknown>) => Promise<unknown>;

export const testSiteOrigin = 'https://openomb.test';

/**
 * Register a tool against a fake server and return its handler and config.
 * Data access should be mocked with `vi.mock` of the relevant `$queries`
 * module in the test file.
 *
 * @param register - A `register*` function from `$server/mcp/tools`.
 */
export function setupTool(register: (server: McpServer, context: McpToolContext) => void) {
  let handler: ToolHandler | undefined;
  let config: Record<string, unknown> | undefined;
  const fakeServer = {
    registerTool: (_name: string, toolConfig: Record<string, unknown>, cb: ToolHandler) => {
      config = toolConfig;
      handler = cb;
    }
  } as unknown as McpServer;

  register(fakeServer, { siteOrigin: testSiteOrigin });

  if (!handler || !config) {
    throw new Error('Tool did not register');
  }

  return { call: handler, config };
}

/**
 * A complete file row with test defaults, for building query results.
 *
 * @param overrides - Fields to set.
 */
export function testFileRow(overrides: Partial<filesSelect> = {}): filesSelect {
  return {
    fileId: '123',
    fileName: 'file.xlsx',
    fileType: 'standard',
    fiscalYear: 2026,
    approvalTimestamp: new Date('2026-01-02T00:00:00.000Z'),
    folder: 'Department of Testing',
    approverTitle: 'Deputy Director',
    fundsProvidedBy: null,
    folderId: null,
    approverTitleId: null,
    fundsProvidedByParsed: null,
    budgetAgencyTitle: null,
    budgetBureauTitle: null,
    budgetAgencyTitleId: null,
    budgetBureauTitleId: null,
    excelUrl: 'https://omb.example/file.xlsx',
    pdfUrl: null,
    sourceUrl: 'https://omb.example/file.json',
    sourceData: null,
    sourceText: null,
    createdAt: null,
    modifiedAt: null,
    removed: false,
    ...overrides
  };
}
