/**
 * Optional shared-token gate for the MCP server, for internal testing before
 * a public launch.  When `APPORTIONMENTS_MCP_TOKEN` is set, requests must
 * carry it; when unset, the server is open (as before).
 *
 * This is a shared secret, not a user identity: the server stays anonymous.
 * Chat apps (Claude.ai, ChatGPT) only support OAuth or no auth, so the token
 * is also accepted in the URL (`?token=`), which those apps treat as part of
 * the server URL.  URLs end up in logs, so treat the token as a light gate and
 * rotate it if it leaks.  See "Access token" in `docs/MCP.md`.
 * @module
 */
import { createHash, timingSafeEqual } from 'node:crypto';
import type { ApportionmentEnvironment } from '$server/utilities';

/**
 * Compare two secrets in constant time.  Hashing first gives equal-length
 * buffers, which `timingSafeEqual` requires, without leaking the length.
 */
function secretsMatch(provided: string, expected: string): boolean {
  const hash = (value: string) => createHash('sha256').update(value).digest();
  return timingSafeEqual(hash(provided), hash(expected));
}

/**
 * Whether a request may use the MCP server.
 *
 * @param request - Incoming request; the token may be an
 *   `Authorization: Bearer <token>` header.
 * @param url - Request URL; the token may be a `token` query parameter.
 * @param token - The configured token; empty means no token is required.
 */
export function hasMcpAccess(request: Request, url: URL, token: string): boolean {
  if (!token) {
    return true;
  }

  const header = request.headers.get('authorization') ?? '';
  const bearer = header.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
  const provided = bearer || url.searchParams.get('token') || '';

  return provided !== '' && secretsMatch(provided, token);
}

/**
 * Whether to tell the public about the MCP server (on `/developers` and in
 * `/llms.txt`): only when it is enabled and open to everyone, so we don't
 * advertise a server people cannot use.
 */
export function isMcpListed({
  mcpEnabled,
  mcpToken
}: Pick<ApportionmentEnvironment, 'mcpEnabled' | 'mcpToken'>): boolean {
  return mcpEnabled && !mcpToken;
}
