import * as Sentry from '@sentry/sveltekit';
import type { HandleClientError } from '@sveltejs/kit';
import env from '$lib/environment';

// Only setup if there is a Sentry DSN provided
if (env.sentrySvelteDsn) {
  Sentry.init({
    dsn: env.sentrySvelteDsn,
    environment: env.environment,
    tracesSampleRate: 0.2,
    replaysSessionSampleRate: 0.1,
    replaysOnErrorSampleRate: 1,
    // v11 replaced per-transaction profilesSampleRate with session-based sampling.
    // 'trace' profiles automatically while a sampled trace is active.
    profileSessionSampleRate: 0.2,
    profileLifecycle: 'trace',
    integrations: [Sentry.replayIntegration(), Sentry.browserProfilingIntegration()],
    // Noise from browser extensions and injected scripts, not our code
    ignoreErrors: [
      'Non-Error promise rejection captured with value: null',
      "Can't find variable: CONFIG",
      /violates the following Content Security Policy directive because 'unsafe-eval'/
    ]
  });
}

const CHUNK_RELOAD_KEY = 'chunk_reload_attempted_at';
const CHUNK_RELOAD_WINDOW_MS = 30_000;

/**
 * When old cached HTML references chunk hashes that no longer exist after a new
 * deployment, reload once to fetch fresh HTML. Returns true if a reload was started.
 *
 * A timestamp (rather than a flag) prevents a reload loop when the error persists right
 * after reloading, while still allowing a reload after a later deployment in the same tab.
 */
function reloadForChunkError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  const isChunkError =
    message.includes('Failed to fetch dynamically imported module') ||
    message.includes('error loading dynamically imported module') ||
    message.includes('Importing a module script failed');
  if (!isChunkError || typeof sessionStorage === 'undefined') {
    return false;
  }

  const lastReload = Number(sessionStorage.getItem(CHUNK_RELOAD_KEY));
  if (lastReload && Date.now() - lastReload < CHUNK_RELOAD_WINDOW_MS) {
    return false;
  }

  sessionStorage.setItem(CHUNK_RELOAD_KEY, String(Date.now()));
  window.location.reload();
  return true;
}

// Check for a recoverable chunk error before Sentry's handler, which reports the error
// before calling any wrapped handler. Only errors we can't recover from get reported.
// No-op handler keeps events marked as handled, as before.
const sentryHandleError = Sentry.handleErrorWithSentry<HandleClientError>(() => {});
export const handleError: HandleClientError = (input) => {
  if (reloadForChunkError(input.error)) {
    return;
  }
  return sentryHandleError(input);
};
