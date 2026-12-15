# MCP server (beta)

OpenOMB has an experimental [Model Context Protocol](https://modelcontextprotocol.io) (MCP) server at `/mcp`, so AI assistants (Claude, etc.) can answer questions about apportionments using OpenOMB data.

It is disabled unless `APPORTIONMENTS_MCP_ENABLED=true` is set. In production, that is the `mcp_enabled` tofu variable, and the optional [access token](#access-token) is the `mcp_config` secret (see `tofu/README.md`).

## Design rules

- **Same queries as the site.** Tools call the same query functions as the website and REST API (memoized `m*` versions where they exist, cached until the next daily data refresh), so results match what users see. Where an API route has logic worth sharing, move it into a shared function rather than copying it (e.g. `fileSearchWithPaging()` in `$queries/search`).
- **Limited.** Tool inputs are capped (e.g. 25 results per page), request bodies are capped at 64 KB, and the CloudFront WAF rate limits requests (see [Rate limiting](#rate-limiting)).
- **Write content once.** Explanatory content (e.g. the FAQ in `src/lib/content/faq.ts`) is shared by the website, the API, and the MCP server.
- **Beta and verifiable.** The beta notice (`src/lib/content/mcp.ts`) is in the server instructions and every tool result, and results always include `webUrl` (OpenOMB page) and `sourceUrl` (OMB's original JSON or PDF, as collected) where available.
- **Source versus OpenOMB.** OMB's own files sometimes contain odd values. The instructions tell the model to compare against the original (`get_apportionment_source`) before calling something an OpenOMB bug.
- **Stateless.** Each POST gets a fresh server instance; there are no sessions or long-lived streams, so it works across multiple containers.
- **Anonymous and read-only.** For now, the MCP server must never do anything authenticated or change data or settings: no signing in, no subscribing or unsubscribing, no saving searches, no email. This is enforced by:
  - `authHandle` (`src/lib/server/auth.ts`) skipping Auth.js for `/mcp`, so no session is read or refreshed and no cookies are set.
  - An ESLint `no-restricted-imports` rule (`eslint.config.js`) that blocks MCP code from importing auth, user, subscription, email, data-loading, and database-write modules.
  - Every tool declaring `readOnlyHint: true`, checked by the integration test, which also lists the allowed tools explicitly.
  - The instructions telling assistants what the server can't do and to send users to the website for subscriptions.

## Files

```
src/routes/mcp/+server.ts          # HTTP endpoint: flag and Origin checks; serves one request
src/lib/server/mcp/server.ts       # createMcpServer(): server info, instructions, tool registration
src/lib/server/mcp/access.ts       # Optional access token check, and whether to list the server publicly
src/lib/server/mcp/register.ts     # registerReadOnlyTool(): read-only annotations and the cache block for every tool
src/lib/server/mcp/schemas.ts      # Shared input schemas (file, agency, bureau, account, and approver ids)
src/lib/server/mcp/format.ts       # Trims query results; adds links, the beta notice, and cache keys
src/lib/server/mcp/tools/*.ts      # One file per tool
src/lib/content/mcp.ts             # Beta notice and server instructions
src/lib/content/llms.ts            # /llms.txt content: points AI tools to the API and, when enabled, this server
src/lib/content/faq.ts             # FAQ content (also used by /faq and /api/v1/faq)
src/lib/server/data-status.ts      # Data freshness and counts (also used by /api/v1/status)
src/lib/accounts.ts                # groupTafsByAccount() and findNewAccounts() (also used by the account API routes)
src/lib/approvals.ts               # monthlyApprovalCounts() (also used by /api/v1/files/counts)
src/lib/iterations.ts              # Comparing a TAFS with its previous iteration (also used by the file page and /api/v1/files/[fileId]/changes)
```

When the flag is on and no [access token](#access-token) is set, `/developers` shows an "AI assistants (beta)" section with the server URL and how to connect, and `/llms.txt` lists the server. Both hide it otherwise.

## Access token

For internal testing before a public launch, set `APPORTIONMENTS_MCP_TOKEN` to a long random value. `/mcp` then returns `401` unless the request has the token, and the server is no longer mentioned on `/developers` or in `/llms.txt`. Unset it to open the server to everyone.

The token is a shared secret, not a user identity, so the server stays anonymous. Each tester sets it once when adding the server; the AI model never sees it:

- Command-line clients send it as a header, e.g. Claude Code:
  ```bash
  claude mcp add --transport http openomb https://openomb.org/mcp --header "Authorization: Bearer <token>"
  ```
- Claude.ai and ChatGPT only support OAuth or no auth, so add it to the server URL instead: `https://openomb.org/mcp?token=<token>`.

URLs end up in CloudFront logs and connector settings, so treat the token as a light gate and change it if it leaks. The check is in `src/lib/server/mcp/access.ts`.

## Tools

| Tool                        | Data                                                                                                                                  |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `get_faq`                   | `findFaqs()` in `$lib/content/faq` (same content as `/faq` and `/api/v1/faq`)                                                         |
| `search_apportionments`     | `fileSearchWithPaging()` (same as `/api/v1/files/search`)                                                                             |
| `recent_apportionments`     | `mRecentlyApprovedWithTafs()`                                                                                                         |
| `get_apportionment`         | `mFileDetails()` (same data as the file page)                                                                                         |
| `get_apportionment_changes` | `iterationChanges()` in `$queries/files` (same as `/api/v1/files/[fileId]/changes`; same comparison as the file page's change column) |
| `get_apportionment_source`  | `fileRecord()`: OpenOMB's stored copy of OMB's original JSON, or text extracted from PDFs                                             |
| `get_data_status`           | `dataStatus()` in `$server/data-status` (same as `/api/v1/status`)                                                                    |
| `browse_agencies`           | `mAgencies()`, `mBureausByAgency()`, `mAccountsByBureau()` (same as `/api/v1/agencies/...`)                                           |
| `get_account`               | `mAccountDetails()` + `mTafsByAccount()`, grouped by `groupTafsByAccount()`                                                           |
| `list_approvers`            | `mApprovers()` (same as `/api/v1/approvers`); ids feed the search `approver` filter                                                   |
| `find_new_accounts`         | `newAccounts()` in `$queries/tafs` (same as `/api/v1/accounts/new`)                                                                   |
| `count_approvals`           | `approvalCountsByMonth()` in `$queries/files` (same as `/api/v1/files/counts`; uses the site charts' cached query)                    |

## Rate limiting

Rate limiting for the whole site, including `/mcp` and `/api/v1/`, is done by the CloudFront WAF in `tofu/waf.tf`, not in the app. The WAF sees the real client IP and counts across all app containers, and the load balancer only accepts traffic from CloudFront, so the limits can't be bypassed.

- `/mcp` has its own, higher per-IP rule (100 requests per minute), because hosted assistants send many users' requests from a few shared IPs. It is per IP only: with custom keys, the WAF does not count requests missing a key (such as a User-Agent) at all.
- `/mcp` and `/api/v1/` get `429` with a `Retry-After` header when over the limit (not a CAPTCHA, which programmatic clients can't solve).
- The server instructions (`src/lib/content/mcp.ts`) tell assistants how to handle `429`, `403`, and server errors.
- There is no rate limiting in local development or tests.

## New accounts

`find_new_accounts` and `/api/v1/accounts/new` use `findNewAccounts()` in `src/lib/accounts.ts`:

- "New" means an account's first approval in OpenOMB's data (the earliest approval date of any of its files), not that it was created by law. Files without an approval date are left out.
- Accounts first approved before the baseline are never new. The baseline is computed from the data: the earliest approval plus `newAccountBaselineMonths` (12), because many accounts are only apportioned once a year, so everything appears for the first time in the first year.
- Accounts are identified by agency, bureau, and account title ids, so a renamed or moved account looks new. `possiblyRenamedFrom` is set when an earlier account had the same Treasury account code (`tafs.accountId`).

## Caching

Data changes at most once a day, so results can be reused until the next collection.

- Every tool result has a `cache` block: `{ key, tool, args, dataAsOf, validUntil }`, added by `registerReadOnlyTool()`.
  - `key` is the first 16 hex characters of the SHA-256 of the tool name, the arguments (keys sorted, undefined dropped), and the last collection time. The same call gives the same key until the data updates.
  - `validUntil` is the next expected refresh, rounded to the minute (`dataFreshness()`).
- The instructions tell assistants that can write files to save results as `<temp dir>/openomb-mcp/<key>.json` with an `index.jsonl` of tool, args, key, and `validUntil`, check it before calling, and delete expired entries. Assistants without files reuse results already in the conversation.
- REST API users get the same guidance on `/developers`: cache by URL until `nextExpectedUpdate` from `/api/v1/status`.

## Example questions

Each new tool has an integration test phrased around its example question in `tests/integration/mcp.integration-test.ts`.

| Question                                                                 | Tool(s)                                                                                              |
| ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| What is an apportionment?                                                | `get_faq`                                                                                            |
| What did OMB approve most recently?                                      | `recent_apportionments`                                                                              |
| Find FY2026 apportionments with footnotes about funds on hold.           | `search_apportionments`                                                                              |
| Tell me about apportionment file 11567566.                               | `get_apportionment`                                                                                  |
| Is OpenOMB's data up to date?                                            | `get_data_status`                                                                                    |
| What bureaus and accounts does DHS have?                                 | `browse_agencies`                                                                                    |
| When was FEMA's Disaster Relief Fund first apportioned?                  | `browse_agencies` → `get_account`                                                                    |
| Which apportionments did a specific approver sign this year?             | `list_approvers` → `search_apportionments`                                                           |
| What new accounts have been apportioned since October? For DHS?          | `find_new_accounts`                                                                                  |
| How many apportionments did OMB approve for USDA each month in 2025?     | `browse_agencies` → `count_approvals`                                                                |
| What changed in this apportionment compared with the previous iteration? | `get_apportionment_changes`                                                                          |
| How have the footnotes on this apportionment been adjusted?              | `get_apportionment_changes` (`include: ["footnotes"]`), then stepping back through `previous.fileId` |

## Trying it locally

1. Add `APPORTIONMENTS_MCP_ENABLED=true` to your `.env`, then start the dev server: `npm run dev`.
   - Note the port Vite prints; it uses 5174 or higher if 5173 is already taken.
2. Connect an MCP client to `http://localhost:5173/mcp` (adjust the port if needed):
   - Claude Code: add the server, then start a new `claude` session (or run `/mcp` to reconnect) and ask a question:
     ```bash
     claude mcp add --transport http openomb-local http://localhost:5173/mcp
     ```
   - MCP Inspector (a browser UI for calling tools directly): run the following, choose the "Streamable HTTP" transport, and enter the URL:
     ```bash
     npx @modelcontextprotocol/inspector
     ```
   - Check the connection with `claude mcp get openomb-local`; it should show "Connected".
3. Ask the [example questions](#example-questions).
4. Check that answers mention the beta status and link to OpenOMB pages.

To remove it from Claude Code afterwards: `claude mcp remove openomb-local`.

## Adding a tool

1. Find the query function that answers the question (prefer the memoized `m*` version). If an API route has the logic you need, move it into a shared function that both use. The tool must only read data (see "Anonymous and read-only" above).
2. Add `src/lib/server/mcp/tools/<tool-name>.ts` exporting a `register*` function that calls `registerReadOnlyTool()` (`register.ts`), which sets the read-only annotations and adds the beta notice and cache block. The handler returns `{ summary, data }`, or `toolError()` for expected problems such as an unknown id. Cap any size or page inputs, reuse id schemas from `schemas.ts`, and use `summarizeFile()` and the URL helpers from `format.ts`.
3. Register it in `createMcpServer()` in `src/lib/server/mcp/server.ts`, and mention it in the instructions in `src/lib/content/mcp.ts` if the model needs guidance on when to use it.
4. Add tests to `src/lib/server/mcp/tools/tools.test.ts` (uses `setupTool()` from `tests/helpers/mcp.ts`, with the query module mocked), update the tool list in `tests/integration/mcp.integration-test.ts`, and add an example-question test and table row above. If the data is useful outside MCP, add a matching `/api/v1` route and list it on `/developers`.
