import { expect, test } from '@playwright/test';
import { mcpBetaNotice } from '$lib/content/mcp';
import { and, eq, lt, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { db } from '$db/connection';
import { tafs } from '$schema/tafs';

import type { APIRequestContext, APIResponse } from '@playwright/test';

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

/**
 * Call a tool and return its structured result, failing on tool errors.
 */
async function callTool(
  request: APIRequestContext,
  name: string,
  args: Record<string, unknown> = {}
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- tests walk loosely typed JSON results
): Promise<Record<string, any>> {
  const body = await jsonRpcResult(
    await request.post('/mcp', {
      headers,
      data: { jsonrpc: '2.0', id: 100, method: 'tools/call', params: { name, arguments: args } }
    })
  );
  expect(body.result.isError, JSON.stringify(body.result.content)).toBeFalsy();
  return body.result.structuredContent;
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
    'browse_agencies',
    'count_approvals',
    'find_new_accounts',
    'get_account',
    'get_apportionment',
    'get_apportionment_changes',
    'get_apportionment_source',
    'get_data_status',
    'get_faq',
    'list_approvers',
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

test('llms.txt - points AI tools to the API and MCP server', async ({ request }) => {
  const response = await request.get('/llms.txt');
  expect(response.status()).toBe(200);
  expect(response.headers()['content-type']).toMatch(/^text\/plain/);

  // The MCP server is enabled for integration tests
  const body = await response.text();
  expect(body).toMatch(/^# OpenOMB$/m);
  expect(body).toMatch(/^## MCP server \(beta\)$/m);
  expect(body).toMatch(/\(https?:\/\/[^)]+\/mcp\)/);
});

test('developers page - shows how to connect an AI assistant', async ({ page }) => {
  await page.goto('/developers');
  await expect(page.locator('#ai-assistants')).toBeVisible();
  await expect(page.locator('main pre').getByText(/\/mcp$/)).toBeVisible();
  await expect(page.locator('main a[href="/llms.txt"]')).toBeVisible();
});

// Example questions (see "Example questions" in docs/MCP.md).  These assert
// shape and links rather than exact values, which change with the test data.

test('mcp example - is OpenOMB data up to date?', async ({ request }) => {
  const result = await callTool(request, 'get_data_status');
  expect(result.notice).toBe(mcpBetaNotice);
  expect(result.status).toHaveProperty('lastUpdated');
  expect(Date.parse(result.status.nextExpectedUpdate)).not.toBeNaN();

  // Every result can be cached locally until the next collection
  expect(result.cache).toMatchObject({ tool: 'get_data_status', args: {} });
  expect(result.cache.key).toMatch(/^[0-9a-f]{16}$/);
  expect(result.cache.validUntil).toBe(result.status.nextExpectedUpdate);
});

test("mcp example - what accounts does an agency's bureau have, and when were they first apportioned?", async ({
  request
}) => {
  const agencies = await callTool(request, 'browse_agencies');
  expect(agencies.level).toBe('agencies');
  const agency = agencies.agencies[0];
  expect(agency.webUrl).toContain(`/agency/${agency.id}`);

  const bureaus = await callTool(request, 'browse_agencies', { agencyId: agency.id });
  expect(bureaus.level).toBe('bureaus');
  const bureau = bureaus.bureaus[0];

  const accounts = await callTool(request, 'browse_agencies', {
    agencyId: agency.id,
    bureauId: bureau.id
  });
  expect(accounts.level).toBe('accounts');
  const account = accounts.accounts[0];

  const details = await callTool(request, 'get_account', {
    agencyId: agency.id,
    bureauId: bureau.id,
    accountId: account.id
  });
  expect(details.account.webUrl).toBe(account.webUrl);
  expect(details.account).toHaveProperty('firstApproved');
  expect(details.tafs.length).toBeGreaterThan(0);
  expect(details.tafs[0].fiscalYears[0].iterations.length).toBeGreaterThan(0);
});

test('mcp example - which apportionments did an approver sign?', async ({ request }) => {
  const approvers = await callTool(request, 'list_approvers');
  const approver = approvers.approvers[0];
  expect(approver.webUrl).toContain(`/approver/${approver.approverId}`);

  const search = await callTool(request, 'search_apportionments', {
    approver: [approver.approverId]
  });
  expect(search.files.length).toBeGreaterThan(0);
  for (const file of search.files) {
    expect(file.approverId).toBe(approver.approverId);
  }
});

test('mcp - unknown ids are tool errors, not empty results', async ({ request }) => {
  const body = await jsonRpcResult(
    await request.post('/mcp', {
      headers,
      data: {
        jsonrpc: '2.0',
        id: 30,
        method: 'tools/call',
        params: { name: 'browse_agencies', arguments: { agencyId: 'not-an-agency' } }
      }
    })
  );
  expect(body.result.isError).toBe(true);
});

test('status api - returns freshness and counts', async ({ request }) => {
  const response = await request.get('/api/v1/status');
  expect(response.status()).toBe(200);
  const body = await response.json();
  expect(body.results).toHaveProperty('lastUpdated');
  expect(Date.parse(body.results.nextExpectedUpdate)).not.toBeNaN();
  expect(body.results.counts).toHaveProperty('accounts');
});

test('agencies api - drills down from agencies to an account', async ({ request }) => {
  const agencies = await (await request.get('/api/v1/agencies')).json();
  const agencyId = agencies.results[0].budgetAgencyTitleId;

  const agency = await (await request.get(`/api/v1/agencies/${agencyId}`)).json();
  const bureauId = agency.results.bureaus[0].budgetBureauTitleId;

  const bureau = await (
    await request.get(`/api/v1/agencies/${agencyId}/bureaus/${bureauId}`)
  ).json();
  const accountId = bureau.results.accounts[0].accountTitleId;

  const accountPath = `/api/v1/agencies/${agencyId}/bureaus/${bureauId}/accounts/${accountId}`;
  const account = await request.get(accountPath);
  expect(account.status()).toBe(200);
  const accountBody = await account.json();
  expect(accountBody.results.tafs.length).toBeGreaterThan(0);
  expect(accountBody.results).toHaveProperty('firstApproved');

  expect((await request.get(`${accountPath}?fiscalYear=abc`)).status()).toBe(400);
  expect((await request.get('/api/v1/agencies/not-an-agency')).status()).toBe(404);
  expect((await request.get(`/api/v1/agencies/${agencyId}/bureaus/not-a-bureau`)).status()).toBe(
    404
  );
  expect(
    (
      await request.get(`/api/v1/agencies/${agencyId}/bureaus/${bureauId}/accounts/not-an-account`)
    ).status()
  ).toBe(404);
});

test('approvers api - lists approvers with file counts', async ({ request }) => {
  const response = await request.get('/api/v1/approvers');
  expect(response.status()).toBe(200);
  const body = await response.json();
  expect(body.results[0]).toHaveProperty('approverTitleId');
  expect(body.results[0].fileCount).toBeGreaterThan(0);
});

test('mcp example - what new accounts have been apportioned?', async ({ request }) => {
  // An early date is moved up to the baseline, so this covers all new accounts
  const result = await callTool(request, 'find_new_accounts', { since: '2000-01-01', limit: 5 });
  expect(Date.parse(result.since)).not.toBeNaN();
  expect(result.since).toBe(result.baseline);
  expect(result.accounts.length).toBeLessThanOrEqual(5);
  for (const account of result.accounts) {
    expect(Date.parse(account.firstApproved)).toBeGreaterThanOrEqual(Date.parse(result.since));
    expect(account.webUrl).toContain(`/account/${account.accountId}`);
    expect(account).toHaveProperty('possiblyRenamedFrom');
  }
});

test('mcp example - how many apportionments did OMB approve for an agency each month?', async ({
  request
}) => {
  const agencies = await callTool(request, 'browse_agencies');
  const agencyId = agencies.agencies[0].id;

  const all = await callTool(request, 'count_approvals', { agencyId });
  expect(all.total).toBeGreaterThan(0);
  expect(all.total).toBe(
    all.months.reduce((sum: number, m: { fileCount: number }) => sum + m.fileCount, 0)
  );

  // Narrowing to the latest month only counts that month
  const latest = all.months[all.months.length - 1];
  const day = `${latest.year}-${String(latest.month).padStart(2, '0')}-01`;
  const oneMonth = await callTool(request, 'count_approvals', {
    agencyId,
    startDate: day,
    endDate: day
  });
  expect(oneMonth.months).toEqual([latest]);
});

test('new accounts api - pages results and validates parameters', async ({ request }) => {
  const response = await request.get('/api/v1/accounts/new?since=2000-01-01&limit=2');
  expect(response.status()).toBe(200);
  const body = await response.json();
  expect(body.query.since).toBe(body.query.baseline);
  expect(body.paging.size).toBe(2);
  expect(body.results.length).toBeLessThanOrEqual(2);

  expect((await request.get('/api/v1/accounts/new?since=yesterday')).status()).toBe(400);
  expect((await request.get('/api/v1/accounts/new?bureauId=some-bureau')).status()).toBe(400);
});

test('file counts api - counts approvals by month and validates parameters', async ({
  request
}) => {
  const response = await request.get('/api/v1/files/counts');
  expect(response.status()).toBe(200);
  const body = await response.json();
  expect(body.results.total).toBeGreaterThan(0);
  expect(body.results.months[0]).toHaveProperty('fileCount');

  expect((await request.get('/api/v1/files/counts?startDate=2025-13-01')).status()).toBe(400);
  expect((await request.get('/api/v1/files/counts?bureauId=some-bureau')).status()).toBe(400);
});

/**
 * A TAFS in the test data that has an earlier iteration in the same fiscal
 * year, so there is something to compare.
 */
async function tafsWithPreviousIteration() {
  const earlier = alias(tafs, 'earlier');
  const [found] = await db
    .select({ fileId: tafs.fileId, tafsId: tafs.tafsId, tafsTableId: tafs.tafsTableId })
    .from(tafs)
    .innerJoin(
      earlier,
      and(
        eq(earlier.tafsId, tafs.tafsId),
        eq(earlier.fiscalYear, tafs.fiscalYear),
        lt(earlier.iteration, tafs.iteration)
      )
    )
    .orderBy(sql`${tafs.fileId}`)
    .limit(1);
  expect(found, 'test data needs a TAFS with an earlier iteration').toBeDefined();
  return found as { fileId: string; tafsId: string; tafsTableId: string };
}

test('mcp example - what changed in this apportionment since the previous iteration?', async ({
  request
}) => {
  const { fileId, tafsId } = await tafsWithPreviousIteration();
  const result = await callTool(request, 'get_apportionment_changes', { fileId, tafsId });

  const [changes] = result.tafs;
  expect(changes.tafsId).toBe(tafsId);
  expect(changes.previous.webUrl).toContain(`/file/${changes.previous.fileId}`);
  expect(Array.isArray(changes.lines)).toBe(true);
  expect(Array.isArray(changes.footnotes)).toBe(true);
  // Unchanged rows are left out by default
  for (const row of [...changes.lines, ...changes.footnotes]) {
    expect(row.status).not.toBe('unchanged');
  }
});

test('file changes api - matches the change column on the file page', async ({ request, page }) => {
  const { fileId, tafsId, tafsTableId } = await tafsWithPreviousIteration();

  const response = await request.get(`/api/v1/files/${fileId}/changes?tafsId=${tafsId}`);
  expect(response.status()).toBe(200);
  const [changes] = (await response.json()).results.tafs;
  const changedLines = changes.lines.filter((line: { change: number }) => line.change !== 0);
  expect(changedLines.length).toBeGreaterThan(0);

  // The page highlights the same lines, since both use compareTafsLines()
  await page.goto(`/file/${fileId}`);
  const section = page.locator('section.tafs-section', {
    has: page.locator(`[id="tafs_${tafsTableId}"]`)
  });
  await expect(section.locator('tr.has-change')).toHaveCount(changedLines.length);

  const footnotesOnly = await (
    await request.get(`/api/v1/files/${fileId}/changes?include=footnotes&unchanged=true`)
  ).json();
  expect(footnotesOnly.results.tafs[0]).not.toHaveProperty('lines');
  expect(footnotesOnly.results.tafs[0]).toHaveProperty('footnotes');

  expect((await request.get(`/api/v1/files/${fileId}/changes?include=amounts`)).status()).toBe(400);
  expect((await request.get('/api/v1/files/not-a-file/changes')).status()).toBe(404);
});

test('file api - include picks the parts of a file to return', async ({ request }) => {
  const { fileId } = await tafsWithPreviousIteration();
  const get = async (query: string) =>
    (await (await request.get(`/api/v1/files/${fileId}${query}`)).json()).results;

  // Without include, the full file as before
  const full = await get('');
  expect(full.tafs[0]).toHaveProperty('lines');
  expect(full.tafs[0]).toHaveProperty('iterations');
  expect(full).toHaveProperty('footnotes');

  const summary = await get('?include=summary');
  expect(summary.fileId).toBe(fileId);
  expect(summary).not.toHaveProperty('tafs');
  expect(summary).not.toHaveProperty('footnotes');

  const tafsOnly = await get('?include=tafs');
  expect(tafsOnly.tafs[0]).not.toHaveProperty('lines');
  expect(tafsOnly.tafs[0]).not.toHaveProperty('iterations');

  expect((await request.get(`/api/v1/files/${fileId}?include=everything`)).status()).toBe(400);
});
