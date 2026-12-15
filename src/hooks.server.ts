/**
 * Sentry initialization needs to come before anything else
 * https://docs.sentry.io/platforms/javascript/guides/sveltekit/migration/v7-to-v8/#updated-sdk-initialization
 */
import { nodeProfilingIntegration } from '@sentry/profiling-node';
import * as Sentry from '@sentry/sveltekit';
import env from '$lib/environment';

// Only setup if there is a Sentry DSN provided
if (env.sentrySvelteDsn) {
  Sentry.init({
    dsn: env.sentrySvelteDsn,
    environment: env.environment,
    tracesSampleRate: 0.2,
    // v11 replaced per-transaction profilesSampleRate with session-based sampling.
    // On Node, the session is the whole process: each server instance either profiles
    // all of its sampled traces or none of them.
    profileSessionSampleRate: 0.2,
    profileLifecycle: 'trace',
    integrations: [nodeProfilingIntegration()]
  });
}

// ensure we are filtering the spam warnings from our authentication library
//  (we are waiting on this fix
//  https://github.com/nextauthjs/next-auth/issues/12795)
const originalWarn = console.warn;
console.warn = (...data) => {
  if (data.some((message) => message.includes('env-url-basepath-redundant'))) {
    return;
  }
  return originalWarn(...data);
};

/**
 * Now we can set up our server hooks
 */
// Dependencies
import { sequence } from '@sveltejs/kit/hooks';
import type { Handle } from '@sveltejs/kit';
import { dateForCacheInvalidation } from '$lib/utilities';
import { cacheRevalidateSeconds, securityHeaders } from '$config';
import { overrideDrizzleTracer } from '$db/connection';
import { authHandle } from '$server/auth';

// Is production
export const isProduction = (): boolean => env.environment == 'production' || import.meta.env.PROD;

// Override our drizzle tracing so that we see queries
overrideDrizzleTracer();

export const handleError = Sentry.handleErrorWithSentry();

/**
 * Hook to add universal headers to requests
 *
 * Our layout load function has the potential to trigger more than once,
 *  especially when errors are thrown on our client pages.  This ensures we
 *  are only adding our headers once per server request.
 */
const addHeaders: Handle = async ({ event, resolve }) => {
  // If we have a user logged in, do not include caching headers
  //
  // Note: auth() can reject (e.g. a malformed callback-url cookie/param from a bot or
  // scanner triggers Auth.js's internal config validation). That shouldn't take down
  // pages that have nothing to do with authentication, so treat it as logged out.
  const path = event.url.pathname;
  const user = (await event.locals.auth().catch(() => null))?.user;

  // We can't set headers again if they have already been set, so we manage
  // here for global handling.

  // Auth and admin related paths, and the MCP endpoint (POST-only JSON-RPC), should never be cached.
  const noCache = !!user || path.match(/(\/subscribe*|\/api\/v1\/user*|\/auth*|\/admin*|^\/mcp$)/);
  const cacheHeaders = noCache
    ? {
        'Cache-Control': 'private, no-store',
        // TODO: Is the Expires header necessary here?
        Expires: 'Sat, 26 Jul 1997 05:00:00 GMT'
      }
    : {
        // Cache headers.  Given that we know that we will be running the data collection
        // process daily at a certain time, we can use Expires header.  Make sure not to set
        // the max-age in Cache-Control as that will override Expires.
        // https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/Expires
        'Cache-Control': `public, stale-while-revalidate=${isProduction() ? cacheRevalidateSeconds : 10}`,
        Expires: dateForCacheInvalidation().toUTCString()
      };

  // Common headers.
  //
  // Note: These only apply to code routes and not assets or static files.
  // It does look like the default headers for assets are reasonable
  // and they use hashes.  On the other hand, static files don't look to
  // have any cache headers which is not great, so it makes sense to
  // host as much in src/ as possible as opposed to static/.
  //
  // Note: These specific headers cannot be set again otherwise an error
  // will be thrown.
  //
  // Note: CSP headers are configured in `svelte.config.js`
  event.setHeaders({
    ...cacheHeaders,

    // Sentry profiling header
    // https://docs.sentry.io/platforms/javascript/guides/sveltekit/profiling/#step-2-add-document-policy-js-profiling-header
    'Document-Policy': 'js-profiling',

    // Security headers
    ...securityHeaders
  });
  return await resolve(event);
};

// Sentry handle
// With our current version of svelte, we shouldn't need the fetch proxy script
//   - https://github.com/getsentry/sentry-javascript/pull/9969
const sentryHandle = Sentry.sentryHandle({ injectFetchProxyScript: false });

// Add our handlers to each request
export const handle = sequence(sentryHandle, authHandle, addHeaders);
