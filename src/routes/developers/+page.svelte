<script lang="ts">
  import { resolve } from '$app/paths';
  import { formatDate } from '$lib/formatters';
  import type { PageData } from './$types';
  import { siteName, supportEmail, sourceDataUrl } from '$config';
  import { mcpBetaNotice } from '$lib/content/mcp';

  // Props
  export let data: PageData;

  // Derived
  $: ({ lastUpdated, mcpEnabled, mcpUrl } = data);
</script>

<div class="page-container content-container">
  <h1>Developers and Researchers</h1>

  <p>
    The {siteName} project aims to make the Office of Management and Budget's apportionments data more
    accessible to many different audiences. We know that direct access to our data can be much easier
    to work with than using the website for certain purposes. If you would like to see different methods
    or endpoints to the data, please <a href="mailto:{supportEmail}">contact us</a>.
  </p>

  <p>
    If you would like direct access to the source data, it is available at <a
      href={sourceDataUrl}
      rel="external noopener noreferrer">{new URL(sourceDataUrl).hostname}</a
    >.
  </p>

  <p>
    Data collection last completed on <strong>{formatDate(lastUpdated?.complete, 'medium')}</strong
    >.
  </p>

  <!--
  <h2>Bulk downloads</h2>

  <p><em>Coming soon.</em></p>

  <p>
    When the original data is scraped from the <a
      href={sourceDataUrl}
      target="_blank"
      rel="external noopener noreferrer">OMB site</a
    > we bundle up the raw responses.
  </p>

  <ul>
    <li><a href="/#todo">Bulk Download (2024-01-01 at 4:00am EST)</a></li>
    <li><a href="/#todo">Bulk Download (2024-01-01 at 4:00am EST)</a></li>
    <li><a href="/#todo">Bulk Download (2024-01-01 at 4:00am EST)</a></li>
    <li><a href="/#todo">Bulk Download (2024-01-01 at 4:00am EST)</a></li>
  </ul> -->

  <h2>API</h2>

  <p>
    We provide a basic <acronym title="Application Programming Interface">API</acronym> for developers
    to utilize the data in our applications.
  </p>

  <p>
    It is important to note that we try to avoid altering the original data, but we do some basic
    cleanup and re-structuring of the data for better usability and functionality. For more details
    about how our application works and how our data is processed, please see our <a
      rel="external noopener noreferrer"
      href="https://github.com/Protect-Democracy/apportionments/">codebase on Github</a
    >
    and specifically our
    <a
      rel="external noopener noreferrer"
      href="https://github.com/Protect-Democracy/apportionments/tree/main/db/schema"
      >database schema files</a
    >.
  </p>

  <p>
    For AI tools, a summary of the API{mcpEnabled ? ' and our MCP server' : ''} is at
    <a href={resolve('/llms.txt')}>/llms.txt</a>.
  </p>

  <h3>General responses</h3>

  Responses from the API will be in JSON format. A successful response will include the following.

  <pre>{`{
  query: {
    ...any query parameters that were provided
  },
  paging: {
    // If available
    page: 1, // The page number requested
    offset: 0, // The offset of the results
    pages: 10, // Total number of pages available
    size: 50, // Number of results per page
    count: 100 // Total number of results available
  },
  results: ...data
}`}
</pre>

  <h3>Caching</h3>

  <p>
    Data is collected once a day, so responses do not change between updates. Please cache responses
    by URL until the <code>nextExpectedUpdate</code> time from
    <code>/api/v1/status</code>, rather than requesting the same data repeatedly. Requests are rate
    limited, and clients that send too many get a <code>429</code> response with a
    <code>Retry-After</code> header.
  </p>

  <h3>Endpoints</h3>

  <table>
    <thead>
      <tr>
        <th>Endpoint</th>
        <th>Description</th>
        <th>Query parameters</th>
      </tr>
    </thead>

    <tbody>
      <tr>
        <td> <code>/api/v1/accounts/new</code></td>
        <td
          >Accounts first approved on or after a date, most recent first: their first appearance in
          OpenOMB's data, not necessarily newly created. <code class="code-alt"
            >possiblyRenamedFrom</code
          > is set when an earlier account had the same Treasury account code.</td
        >
        <td>
          <ul>
            <li>
              <code class="code-alt">since</code> - Date (YYYY-MM-DD); defaults to 90 days ago.
              Dates before the <code class="code-alt">baseline</code> (one year after the data starts)
              are moved up to it.
            </li>
            <li>
              <code class="code-alt">agencyId</code>, <code class="code-alt">bureauId</code> - Only
              this agency's or bureau's accounts (<code class="code-alt">bureauId</code> requires
              <code class="code-alt">agencyId</code>).
            </li>
            <li>
              <code class="code-alt">page</code>, <code class="code-alt">limit</code> - Paging.
            </li>
          </ul>
        </td>
      </tr>

      <tr>
        <td> <code>/api/v1/agencies</code></td>
        <td>All agencies with file counts and most recent approval.</td>
        <td></td>
      </tr>

      <tr>
        <td> <code>/api/v1/agencies/[agencyId]</code></td>
        <td>One agency's details and its bureaus.</td>
        <td></td>
      </tr>

      <tr>
        <td> <code>/api/v1/agencies/[agencyId]/bureaus/[bureauId]</code></td>
        <td>One bureau's details and its accounts.</td>
        <td></td>
      </tr>

      <tr>
        <td> <code>/api/v1/agencies/[agencyId]/bureaus/[bureauId]/accounts/[accountId]</code></td>
        <td
          >One account's details, first and last approval, and its TAFS by fiscal year with each
          iteration's file and approval date.</td
        >
        <td>
          <ul>
            <li>
              <code class="code-alt">fiscalYear</code> - Only include TAFS iterations for this fiscal
              year.
            </li>
          </ul>
        </td>
      </tr>

      <tr>
        <td> <code>/api/v1/approvers</code></td>
        <td
          >Approvers with file counts and most recent approval. Use <code class="code-alt"
            >approverTitleId</code
          >
          with the search endpoint's <code class="code-alt">approver</code> parameter.</td
        >
        <td></td>
      </tr>

      <tr>
        <td> <code>/api/v1/collections</code></td>
        <td>Get a list of completed collections (i.e. scraping runs).</td>
        <td></td>
      </tr>

      <tr>
        <td> <code>/api/v1/files/[fileId]</code></td>
        <td>Get the details of a single file if you know the <strong>File ID</strong></td>
        <td>
          <ul>
            <li>
              <code class="code-alt">sourceData</code> - Set to anything to include source data in response;
              defaults to false.
            </li>
            <li>
              <code class="code-alt">include</code> - Comma-separated parts to return:
              <code class="code-alt">summary</code> (file fields only),
              <code class="code-alt">tafs</code>, <code class="code-alt">lines</code>,
              <code class="code-alt">iterations</code>, <code class="code-alt">footnotes</code>, or
              <code class="code-alt">all</code> (the default).
            </li>
          </ul>
        </td>
      </tr>

      <tr>
        <td> <code>/api/v1/files/[fileId]/changes</code></td>
        <td
          >What changed in each of the file's TAFS since the previous iteration: line amounts and
          footnotes, matching the change column on the file page.</td
        >
        <td>
          <ul>
            <li><code class="code-alt">tafsId</code> - Only this TAFS.</li>
            <li>
              <code class="code-alt">include</code> - <code class="code-alt">lines</code>,
              <code class="code-alt">footnotes</code>, or <code class="code-alt">all</code> (the default).
            </li>
            <li>
              <code class="code-alt">unchanged</code> - Set to <code class="code-alt">true</code> to also
              return unchanged lines and footnotes.
            </li>
          </ul>
        </td>
      </tr>

      <tr>
        <td> <code>/api/v1/files/counts</code></td>
        <td
          >Number of files approved per month, with a total. Files without an approval date (most
          spend plans) are not counted.</td
        >
        <td>
          <ul>
            <li>
              <code class="code-alt">agencyId</code>, <code class="code-alt">bureauId</code>,
              <code class="code-alt">approverId</code>, <code class="code-alt">folderId</code> -
              Only these files (<code class="code-alt">bureauId</code> requires
              <code class="code-alt">agencyId</code>).
            </li>
            <li>
              <code class="code-alt">startDate</code>, <code class="code-alt">endDate</code> - Dates (YYYY-MM-DD);
              whole months from and to these dates.
            </li>
          </ul>
        </td>
      </tr>

      <tr>
        <td> <code>/api/v1/files/recent</code></td>
        <td>Get recently approved files.</td>
        <td>
          <ul>
            <li>
              <code class="code-alt">limit</code> - Limit number of results; defaults to 50; limit is
              1000.
            </li>
          </ul>
        </td>
      </tr>

      <tr>
        <td> <code>/api/v1/files/search</code></td>
        <td
          >Search for files using various parameters. Can copy the URL query parameters from the <a
            href={resolve('/search')}>search page</a
          >.</td
        >
        <td>
          <ul>
            <li>
              <code class="code-alt">term</code> - Keyword to search in multiple fields across files,
              lines, and footnotes.
            </li>
            <li>
              <code class="code-alt">agencyBureau</code> - Search in a specific agency or bureau, in format
              ACCOUNT_ID or ACCOUNT_ID,BUREAU_ID.
            </li>
            <li><code class="code-alt">tafs</code> - Keyword search specifically for TAFS.</li>
            <li>
              <code class="code-alt">account</code> - Keyword search specifically for accounts.
            </li>
            <li>
              <code class="code-alt">approver</code> - Approver ID; utilize multiple approver query params
              for multiple values.
            </li>
            <li>
              <code class="code-alt">year</code> - Approval year; utilize multiple year query params for
              multiple values.
            </li>
            <li>
              <code class="code-alt">approvedStart</code> - Date in ISO YYYY-MM-DD format to limit approvals
              by.
            </li>
            <li>
              <code class="code-alt">approvedEnd</code> - Date in ISO YYYY-MM-DD format to limit approvals
              by.
            </li>
            <li>
              <code class="code-alt">apportionmentType</code> - Limit files based on source type. Should
              be either "Letter (PDF)" or "Standard (Excel)".
            </li>
            <li>
              <code class="code-alt">lineNum</code> - Line number ID; utilize multiple year query params
              for multiple values.
            </li>
            <li>
              <code class="code-alt">footnoteNum</code> - Contains a certain footnote type, either A or
              B.
            </li>
            <li>
              <code class="code-alt">sort</code> - Should be approved_desc, approved_asc, agency_asc,
              bureau_asc, or account_asc. Defaults to approved_desc.
            </li>
            <li>
              <code class="code-alt">limit</code> - Limit number of results; defaults to 50; limit is
              1000.
            </li>
            <li><code class="code-alt">page</code> - Page number to return; defaults to 1.</li>
          </ul>
        </td>
      </tr>

      <tr>
        <td> <code>/api/v1/folders</code></td>
        <td>Get the full list of folders.</td>
        <td></td>
      </tr>

      <tr>
        <td> <code>/api/v1/status</code></td>
        <td
          >When data was last updated, when it next expects to change (<code class="code-alt"
            >nextExpectedUpdate</code
          >), and dataset counts.</td
        >
        <td></td>
      </tr>
    </tbody>
  </table>

  {#if mcpEnabled}
    <h2 id="ai-assistants">AI assistants (beta)</h2>

    <p>
      AI assistants such as Claude can use {siteName} data directly through our
      <a href="https://modelcontextprotocol.io" rel="external noopener noreferrer"
        >Model Context Protocol</a
      >
      (MCP) server. An assistant can search apportionments, look up agencies and accounts, see what changed
      between iterations, and answer questions from our <a href={resolve('/faq')}>FAQ</a>, linking
      to {siteName} pages for what it finds.
    </p>

    <p><strong>{mcpBetaNotice}</strong></p>

    <p>Add this server URL to your assistant:</p>

    <pre>{mcpUrl}</pre>

    <ul>
      <li>
        Claude: add it as a
        <a
          href="https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp"
          rel="external noopener noreferrer">custom connector</a
        >.
      </li>
      <li>
        Claude Code: <code>claude mcp add --transport http openomb {mcpUrl}</code>
      </li>
      <li>
        ChatGPT: add it as a
        <a
          href="https://developers.openai.com/api/docs/guides/developer-mode"
          rel="external noopener noreferrer">custom MCP server</a
        >.
      </li>
      <li>
        OpenAI Codex CLI: <code>codex mcp add openomb --url {mcpUrl}</code>
      </li>
      <li>
        Gemini CLI: <code>gemini mcp add --transport http openomb {mcpUrl}</code>
      </li>
      <li>Other assistants: any that support remote MCP servers over Streamable HTTP.</li>
    </ul>

    <p>Then ask questions such as:</p>

    <ul>
      <li>What is an apportionment?</li>
      <li>What new accounts have been apportioned since October?</li>
      <li>How many apportionments did OMB approve for USDA each month in 2025?</li>
      <li>What changed in this apportionment compared with the previous iteration?</li>
    </ul>

    <p>
      The server is anonymous and read-only: it cannot sign you in or manage email subscriptions,
      which are only available on this website. It is rate limited like the API, and assistants are
      told to reuse results until the data next changes.
    </p>
  {/if}
</div>

<style>
  table {
    td:nth-child(2) {
      max-width: 15rem;
    }

    td:nth-child(3) {
      font-size: var(--font-size-small);

      code {
        font-size: var(--font-size-small);
      }
    }
  }
</style>
