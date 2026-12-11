// Dependencies
import { error } from '@sveltejs/kit';
import { createMcpHandler } from '@modelcontextprotocol/server';
import { environmentVariables } from '$server/utilities';
import { createMcpServer } from '$server/mcp/server';

// Types
import type { RequestHandler } from './$types';

/**
 * MCP (Model Context Protocol) endpoint (beta), Streamable HTTP transport.
 *
 * Read-only, public, and stateless: each POST gets a fresh server instance
 * and nothing is kept between requests, so it works across multiple app
 * containers without sticky sessions.  Disabled (404) unless
 * `APPORTIONMENTS_MCP_ENABLED` is set.  See `docs/MCP.md`.
 *
 * Rate limiting is done by the CloudFront WAF (`tofu/waf.tf`), not here:
 * the WAF sees the real client IP and counts across all app containers.
 */

// MCP requests are small JSON-RPC messages; cap well below the SDK's 4 MiB default
const maxRequestBodySize = 64 * 1024;

/**
 * Whether a browser-supplied Origin header is allowed.  Non-browser MCP
 * clients send no Origin; a browser page on another site must not be able
 * to drive the endpoint (MCP spec DNS-rebinding guidance).
 */
function isAllowedOrigin(origin: string | null, siteOrigin: string): boolean {
  return origin === null || origin === siteOrigin;
}

export const POST: RequestHandler = async (event) => {
  if (!environmentVariables().mcpEnabled) {
    error(404, 'Not found');
  }

  if (!isAllowedOrigin(event.request.headers.get('origin'), event.url.origin)) {
    return new Response('Forbidden origin', { status: 403 });
  }

  // A fresh, stateless server per request.  No sessions are kept, tools send
  // no mid-call notifications (so the default response mode answers with
  // plain JSON), and listen subscriptions are refused since this server
  // never emits change notifications.
  const handler = createMcpHandler(() => createMcpServer({ siteOrigin: event.url.origin }), {
    maxSubscriptions: 0,
    maxRequestBodySize,
    onerror: (err) => {
      // Includes rejected (malformed) client requests, so log rather than
      // report to Sentry, to avoid noise from bad or probing clients.
      console.warn(`MCP: ${err.message}`);
    }
  });

  return handler.fetch(event.request);
};

/**
 * Every other method: there is no SSE stream or session to GET or DELETE in
 * stateless mode.
 */
export const fallback: RequestHandler = async () => {
  if (!environmentVariables().mcpEnabled) {
    error(404, 'Not found');
  }

  return new Response('Method not allowed', { status: 405, headers: { allow: 'POST' } });
};
