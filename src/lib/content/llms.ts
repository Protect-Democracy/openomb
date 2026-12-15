/**
 * Content for `/llms.txt` (https://llmstxt.org): a short Markdown guide that
 * tells AI tools what the site is and where its machine-readable data is, so
 * they use the API or MCP server rather than crawling pages.
 * @module
 */
import { siteDescription, siteName } from '$config';
import { mcpBetaNotice } from '$lib/content/mcp';

/**
 * Build the `/llms.txt` Markdown.
 *
 * @param options.origin - Site origin for absolute links, e.g. https://openomb.org.
 * @param options.includeMcp - Whether to list the MCP server (only when it is
 *   enabled and open to everyone; see `isMcpListed()`).
 */
export function llmsTxt({ origin, includeMcp }: { origin: string; includeMcp: boolean }): string {
  const link = (path: string) => new URL(path, origin).toString();

  const sections = [
    `# ${siteName}`,
    `> ${siteDescription}`,
    [
      `${siteName} collects apportionments (and some spend plans) from OMB's public website, from fiscal year 2022 to the present. Apportionments show when agencies may spend appropriated funds, not what they actually spent.`,
      '',
      `- Use the API${includeMcp ? ' or the MCP server' : ''} rather than crawling pages; the search pages are not meant for crawlers.`,
      '- Data changes at most once a day. Cache responses until `nextExpectedUpdate` from the data status endpoint.',
      '- Clients that send too many requests get HTTP 429 with a `Retry-After` header. Wait that long before retrying.',
      `- Link to ${siteName} pages and OMB's original documents when reporting findings, so readers can verify them.`
    ].join('\n'),
    [
      '## API',
      '',
      `- [API documentation](${link('/developers')}): Endpoints, parameters, and response format`,
      `- [Data status](${link('/api/v1/status')}): When the data was last updated and next expected to change`,
      `- [Search files](${link('/api/v1/files/search')}): Search apportionment files by keyword, agency, account, approver, date, and more`,
      `- [Recent files](${link('/api/v1/files/recent')}): The most recently approved files`,
      `- [Agencies](${link('/api/v1/agencies')}): Agencies, with their bureaus and accounts under each`,
      `- [Approvals by month](${link('/api/v1/files/counts')}): Number of files approved per month`,
      `- [FAQ](${link('/api/v1/faq')}): Definitions and background, such as what an apportionment or a TAFS is`
    ].join('\n'),
    ...(includeMcp
      ? [
          [
            '## MCP server (beta)',
            '',
            `- [MCP endpoint](${link('/mcp')}): Model Context Protocol server (Streamable HTTP), anonymous and read-only. ${mcpBetaNotice}`,
            `- [Connecting an AI assistant](${link('/developers#ai-assistants')}): How to add the server to an assistant`
          ].join('\n')
        ]
      : []),
    [
      '## Optional',
      '',
      `- [FAQ](${link('/faq')}): Frequently asked questions about apportionments and ${siteName}`,
      `- [About](${link('/about')}): About the project`,
      `- [Sitemap](${link('/sitemap.xml')}): Agency, bureau, account, and file pages`
    ].join('\n')
  ];

  return `${sections.join('\n\n')}\n`;
}
