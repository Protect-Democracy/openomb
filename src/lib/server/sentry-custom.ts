/**
 * Custom sentry integration
 * This is required for our task scripts since Sentry only has an integration for cron scheduled tasks
 *    @todo - if we switch to a scheduled cron this can potentially be revisted
 */

// Dependencies
import * as Sentry from '@sentry/node';
import { nodeProfilingIntegration } from '@sentry/profiling-node';
import { environmentVariables } from './utilities';

// Derived from @sentry/node so we don't depend on the deprecated @sentry/types package
type StartSpanOptions = Parameters<typeof Sentry.startSpan>[0];
type MonitorConfig = NonNullable<Parameters<typeof Sentry.withMonitor>[2]>;

// Environment variables
const env = environmentVariables();

/**
 * Setup Node Sentry integration.
 */
export function setupCustomSentry() {
  if (!env.sentryNodeDsn) {
    return;
  }

  Sentry.init({
    dsn: env.sentryNodeDsn,
    environment: env.environment,
    // v11 replaced per-transaction profilesSampleRate with session-based sampling.
    // 'trace' profiles automatically while a sampled trace is active.
    profileSessionSampleRate: 1,
    profileLifecycle: 'trace',
    tracesSampleRate: 1,
    integrations: [nodeProfilingIntegration()]
  });
}

export type Span = Sentry.Span;
export type ObservedFunction<T> = (span: Span) => T;
type SpanOptions = StartSpanOptions | string;

function getSpanOptions(opts: SpanOptions): StartSpanOptions {
  if (typeof opts == 'string') {
    return { name: opts };
  }
  return opts;
}

/**
 * Manual implementation wrapper to create a new (isolated) sentry context
 */
export async function createTransaction<T>(opts: SpanOptions, observe: ObservedFunction<T>) {
  return Sentry.withIsolationScope(async (scope) => {
    return await Sentry.startSpan(
      {
        op: 'function',
        ...getSpanOptions(opts),
        forceTransaction: true,
        scope
      },
      (span) => observe(span)
    );
  });
}

/**
 * Manual implementation wrapper to run cron tasks with sentry
 * https://docs.sentry.io/platforms/javascript/guides/node/crons/#upserting-cron-monitors
 */
export async function createCron<T>(
  opts: SpanOptions,
  observe: () => Promise<T>,
  config: MonitorConfig
) {
  const spanOptions = getSpanOptions(opts);
  return Sentry.withMonitor(spanOptions.name, async () => await observe(), config);
}

/**
 * Manual implementation wrapper to create a span
 *  This span will automatically become a child of the current active parent
 *  To create an isolated span, use `createTransaction`
 */
export async function createSpan<T>(opts: SpanOptions, observe: ObservedFunction<T>) {
  return Sentry.withActiveSpan(Sentry.getActiveSpan() || null, async () => {
    return await Sentry.startSpan(
      {
        op: 'function',
        ...getSpanOptions(opts)
      },
      (span) => observe(span)
    );
  });
}
