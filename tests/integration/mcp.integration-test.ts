import { expect, test } from '@playwright/test';
import { mcpBetaNotice } from '$lib/content/mcp';

import type { APIResponse } from '@playwright/test';

/**
 * End-to-end checks of the MCP endpoint (beta), enabled for tests via
 * APPORTIONMENTS_MCP_ENABLED in tests/playwright.setup.ts.  Uses the 2025-era
 * (stateless) protocol, which is what most clients currently speak.
 */
const protocolVersion = '2025-11-25';
const headers = {
  'content-type': 'application/json',
  accept: 'application/json, text/event-stream',
  'mcp-protocol-version': protocolVersion
};

/**
 * Parse a JSON-RPC response that may be plain JSON or SSE-framed.
 */
async function jsonRpcResult(response: APIResponse) {
  const text = await response.text();
  const json = text.trim().startsWith('{')
    ? text
    : text
        .split('\n')
        .filter((line) => line.startsWith('data: '))
        .map((line) => line.slice('data: '.length))
        .join('');
  return JSON.parse(json);
}

test('mcp - initialize includes the beta notice and is not cached', async ({ request }) => {
  const response = await request.post('/mcp', {
    headers,
    data: {
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion, capabilities: {}, clientInfo: { name: 'test', version: '0' } }
    }
  });

  expect(response.status()).toBe(200);
  expect(response.headers()['cache-control']).toContain('no-store');

  const body = await jsonRpcResult(response);
  expect(body.result.serverInfo.title).toBe('OpenOMB (beta)');
  expect(body.result.instructions).toContain(mcpBetaNotice);
  // Rate limiting is done by the WAF, so assistants must be told how to back off
  expect(body.result.instructions).toContain('HTTP 429');
});

test('mcp - lists tools and answers an FAQ question', async ({ request }) => {
  const list = await jsonRpcResult(
    await request.post('/mcp', {
      headers,
      data: { jsonrpc: '2.0', id: 2, method: 'tools/list' }
    })
  );
  // An explicit list, so adding a tool means updating this test and checking
  // it against the anonymous, read-only rule in docs/MCP.md.
  expect(list.result.tools.map((t: { name: string }) => t.name).sort()).toEqual([
    'get_apportionment',
    'get_apportionment_source',
    'get_faq',
    'recent_apportionments',
    'search_apportionments'
  ]);
  for (const tool of list.result.tools) {
    expect(tool.annotations?.readOnlyHint, tool.name).toBe(true);
    expect(tool.annotations?.destructiveHint, tool.name).not.toBe(true);
  }

  const call = await jsonRpcResult(
    await request.post('/mcp', {
      headers,
      data: {
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: { name: 'get_faq', arguments: { query: 'What is an apportionment?' } }
      }
    })
  );
  expect(call.result.isError).toBeFalsy();
  expect(call.result.structuredContent.notice).toBe(mcpBetaNotice);
  expect(call.result.structuredContent.faqs[0].id).toBe('what-is-apportionment');
});

test('mcp - rejects other methods and cross-site origins', async ({ request }) => {
  expect((await request.get('/mcp')).status()).toBe(405);

  const crossSite = await request.post('/mcp', {
    headers: { ...headers, origin: 'https://evil.example' },
    data: { jsonrpc: '2.0', id: 4, method: 'tools/list' }
  });
  expect(crossSite.status()).toBe(403);
});

test('mcp - ignores sign-in sessions and never sets cookies', async ({ request }) => {
  // A browser-like request carrying (invalid) Auth.js session cookies.  On
  // other routes Auth.js would read the session and clear or refresh these
  // cookies; /mcp must skip auth entirely.
  const response = await request.post('/mcp', {
    headers: {
      ...headers,
      cookie: 'authjs.session-token=not-a-session; __Secure-authjs.session-token=not-a-session'
    },
    data: { jsonrpc: '2.0', id: 20, method: 'tools/list' }
  });

  expect(response.status()).toBe(200);
  expect(response.headers()['set-cookie']).toBeUndefined();
});

test('faq api - finds an FAQ by id', async ({ request }) => {
  const response = await request.get('/api/v1/faq?id=what-is-tas-tafs');
  expect(response.status()).toBe(200);

  const body = await response.json();
  expect(body.results).toHaveLength(1);
  expect(body.results[0].url).toMatch(/\/faq#faq-what-is-tas-tafs$/);
  expect(body.results[0].answerText).not.toMatch(/<[a-z]/i);

  expect((await request.get('/api/v1/faq?id=nope')).status()).toBe(404);
});
