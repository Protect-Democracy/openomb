# MCP server (beta)

OpenOMB has an experimental [Model Context Protocol](https://modelcontextprotocol.io) (MCP) server at `/mcp`, so AI assistants (Claude, etc.) can answer questions about apportionments using OpenOMB data.

> **Status: proof of concept.** It is disabled unless `APPORTIONMENTS_MCP_ENABLED=true` is set, and is not yet configured for production (CloudFront/WAF).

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
src/lib/server/mcp/format.ts       # Trims query results; adds links and the beta notice
src/lib/server/mcp/tools/*.ts      # One file per tool
src/lib/content/mcp.ts             # Beta notice and server instructions
src/lib/content/faq.ts             # FAQ content (also used by /faq and /api/v1/faq)
```

## Tools

| Tool                       | Data                                                                                      |
| -------------------------- | ----------------------------------------------------------------------------------------- |
| `get_faq`                  | `findFaqs()` in `$lib/content/faq` (same content as `/faq` and `/api/v1/faq`)             |
| `search_apportionments`    | `fileSearchWithPaging()` (same as `/api/v1/files/search`)                                 |
| `recent_apportionments`    | `mRecentlyApprovedWithTafs()`                                                             |
| `get_apportionment`        | `mFileDetails()` (same data as the file page)                                             |
| `get_apportionment_source` | `fileRecord()`: OpenOMB's stored copy of OMB's original JSON, or text extracted from PDFs |

## Rate limiting

Rate limiting for the whole site, including `/mcp` and `/api/v1/`, is done by the CloudFront WAF in `tofu/waf.tf`, not in the app. The WAF sees the real client IP and counts across all app containers, and the load balancer only accepts traffic from CloudFront, so the limits can't be bypassed.

- `/mcp` has its own rule, counted per IP and User-Agent, because hosted assistants send many users' requests from a few shared IPs.
- `/mcp` and `/api/v1/` get `429` with a `Retry-After` header when over the limit (not a CAPTCHA, which programmatic clients can't solve).
- The server instructions (`src/lib/content/mcp.ts`) tell assistants how to handle `429`, `403`, and server errors.
- There is no rate limiting in local development or tests.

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
3. Ask things like:
   - "What is an apportionment?"
   - "What did OMB approve most recently?"
   - "Find FY2026 apportionments with footnotes about funds on hold."
   - "Tell me about apportionment file 11567566."
4. Check that answers mention the beta status and link to OpenOMB pages.

To remove it from Claude Code afterwards: `claude mcp remove openomb-local`.

## Adding a tool

1. Find the query function that answers the question (prefer the memoized `m*` version). If an API route has the logic you need, move it into a shared function that both use. The tool must only read data (see "Anonymous and read-only" above); set `annotations: { readOnlyHint: true, openWorldHint: false }`.
2. Add `src/lib/server/mcp/tools/<tool-name>.ts` exporting a `register*` function. Cap any size or page inputs, use `summarizeFile()`/`toolResult()` from `format.ts`, and return `toolError()` for expected problems such as an unknown id.
3. Register it in `createMcpServer()` in `src/lib/server/mcp/server.ts`, and mention it in the instructions in `src/lib/content/mcp.ts` if the model needs guidance on when to use it.
4. Add tests to `src/lib/server/mcp/tools/tools.test.ts` (uses `setupTool()` from `tests/helpers/mcp.ts`, with the query module mocked), and update the tool list in `tests/integration/mcp.integration-test.ts`.
