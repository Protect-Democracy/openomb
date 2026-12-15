import { describe, expect, it } from 'vitest';
import { hasMcpAccess, isMcpListed } from './access';

const token = 'test-token-123';

/** Build a request and its URL, as SvelteKit gives them to the route. */
function requestFor(path: string, headers: Record<string, string> = {}) {
  const url = new URL(path, 'https://openomb.example');
  return { request: new Request(url, { method: 'POST', headers }), url };
}

describe('hasMcpAccess', () => {
  it('allows every request when no token is configured', () => {
    const { request, url } = requestFor('/mcp');
    expect(hasMcpAccess(request, url, '')).toBe(true);
  });

  it('accepts the token as a bearer header', () => {
    const { request, url } = requestFor('/mcp', { authorization: `Bearer ${token}` });
    expect(hasMcpAccess(request, url, token)).toBe(true);
  });

  it('accepts the token in the URL, for clients that cannot send headers', () => {
    const { request, url } = requestFor(`/mcp?token=${token}`);
    expect(hasMcpAccess(request, url, token)).toBe(true);
  });

  it('rejects a missing, empty, or wrong token', () => {
    for (const [path, headers] of [
      ['/mcp', {}],
      ['/mcp?token=', {}],
      ['/mcp?token=wrong', {}],
      [`/mcp?token=${token}x`, {}],
      ['/mcp', { authorization: 'Bearer wrong' }],
      ['/mcp', { authorization: token }]
    ] as const) {
      const { request, url } = requestFor(path, headers);
      expect(hasMcpAccess(request, url, token), path).toBe(false);
    }
  });

  it('rejects a wrong header even with a correct URL token', () => {
    // The header wins, so a stale client header cannot be masked by the URL
    const { request, url } = requestFor(`/mcp?token=${token}`, {
      authorization: 'Bearer wrong'
    });
    expect(hasMcpAccess(request, url, token)).toBe(false);
  });
});

describe('isMcpListed', () => {
  it('lists the server only when it is enabled and needs no token', () => {
    expect(isMcpListed({ mcpEnabled: true, mcpToken: '' })).toBe(true);
    expect(isMcpListed({ mcpEnabled: true, mcpToken: token })).toBe(false);
    expect(isMcpListed({ mcpEnabled: false, mcpToken: '' })).toBe(false);
  });
});
