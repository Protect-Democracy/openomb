/**
 * Methods for some basic, in-memory caching for the server
 *
 * Note that we are using LRU cache because it is highly used
 * and has some
 */

// Dependencies
import { LRUCache } from 'lru-cache';
import debug from 'debug';
import { environmentVariables } from './utilities';
import { secondsToCacheInvalidation } from '$lib/utilities';

// Debugger
const debugLogger = debug('apportionments:cache');

type SetCacheOptions = {
  // A function is evaluated each time a value is cached, for TTLs that depend on the current
  // time (e.g. "until the next daily data refresh").
  ttl?: number | (() => number);
};

// Env
const env = environmentVariables();

// Defaults for caching
const cacheOptions = {
  // Just in case
  max: 1000000,
  // 200MB
  maxSize: 1000000 * 200,
  // Convert items to bytes
  sizeCalculation: (value: unknown) => {
    try {
      return Buffer.byteLength(JSON.stringify(value));
    } catch {
      throw new Error(`Could not stringify cache value`);
    }
  },
  allowStale: false,
  // At most check time every second
  ttlResolution: 1000
};
export const cache = new LRUCache<string, NonNullable<unknown>>(cacheOptions);

/**
 * Default TTL for anything
 */
export function defaultTtl() {
  return env.environment === 'production' ? 1000 * 60 * 60 * 1 : 2000;
}

/**
 * Default TTL for data which gets updated daily
 */
export function defaultTtlData() {
  if (env.environment === 'production') {
    return secondsToCacheInvalidation() * 1000;
  }

  return 2000;
}

/**
 * Wrapper around cache get
 */
export function cacheGet<T>(key: string): T | undefined {
  return cache.get(key) as T | undefined;
}

/**
 * Wrapper around cache set
 */
export function cacheSet<T extends NonNullable<unknown>>(
  key: string,
  value: T,
  options: SetCacheOptions = {}
) {
  // Don't mutate options; memoized functions share one options object across calls.
  const ttl = typeof options.ttl === 'function' ? options.ttl() : options.ttl;
  return cache.set(key, value, { ...options, ttl: ttl || defaultTtl() });
}

/**
 * Make cache id
 *
 * This will not create a unique id necessarily.
 */
export function cacheId(identifiers: unknown) {
  if (!identifiers || (Array.isArray(identifiers) && identifiers.length === 0)) {
    return '';
  }

  try {
    return JSON.stringify(identifiers);
  } catch (e: Error | unknown) {
    throw new Error(
      `Could not stringify identifiers to make cache Id: ${e instanceof Error ? e.message : String(e)}`,
      { cause: e }
    );
  }
}

// Calls that missed the cache and are still running, keyed by cache id.
const inFlight = new Map<string, Promise<unknown>>();

/**
 * Memoize an async function
 *
 * The cache key is the function name plus its arguments, so memoized functions need
 * unique names and JSON-serializable arguments.
 *
 * Concurrent calls with the same key share one in-flight call. Without this, a burst of
 * requests after the cache expires (e.g. a crawler) would run the same slow query many
 * times in parallel.
 */
export function memoizeAsync<Args extends unknown[], Return>(
  fn: (...args: Args) => Promise<Return> | Return,
  options: SetCacheOptions = {}
) {
  return async (...args: Args): Promise<Return> => {
    const id = `${fn.name}-${cacheId(args)}`;

    const cachedValue = cacheGet<Return>(id);
    if (cachedValue) {
      debugLogger(`Cache hit for ${id}`);
      return cachedValue;
    }

    const pending = inFlight.get(id);
    if (pending) {
      debugLogger(`Joining in-flight call for ${id}`);
      return pending as Promise<Return>;
    }

    debugLogger(`Cache miss for ${id}`);
    const call = (async () => {
      try {
        const result = await fn(...args);
        // Nullish values can't be stored in the LRU cache and would be treated as a miss anyway
        if (result !== null && result !== undefined) {
          cacheSet(id, result, options);
        }
        return result;
      } finally {
        inFlight.delete(id);
      }
    })();
    inFlight.set(id, call);
    return call;
  };
}

/**
 * Memoize data function such as a query
 *
 * Defaults TTL to the time until the next daily data refresh, calculated when each value
 * is cached. (Calculating it once here would freeze it at module load time, so entries
 * would expire at the wrong time after the first day.)
 */
export function memoizeDataAsync<Args extends unknown[], Return>(
  fn: (...args: Args) => Promise<Return> | Return,
  options: SetCacheOptions = {}
) {
  return memoizeAsync<Args, Return>(fn, { ...options, ttl: options.ttl ?? defaultTtlData });
}

/**
 * Clear entire cache
 */
export function clearAll() {
  cache.clear();
}
