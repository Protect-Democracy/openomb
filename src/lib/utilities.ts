/**
 * General utilities that should run fine on server or client.
 */

import { uniq } from 'lodash-es';
import { DateTime } from 'luxon';
import { collectionHour, collectionMinute, collectionTimezone } from '$config';
import { apportionmentTypeSpendPlan } from '$config/files';
import type { filesSelect } from '$schema/files';

/**
 * Get seconds to the next specific time in a timezone.
 *
 * For example, how many seconds from 11:30pm to 12:30pm (1hr)
 * or from 5:20pm to 3:40am (9hrs 20minutes)
 *
 * @param hour Hour in 24 format of the day
 * @param minute Minute of the hour
 * @param timezone Timezone to convert to
 */
export const secondsToZonedTime = function (
  hour: number,
  minute: number,
  timezone: string,
  dateToCompare: string | Date = new Date(),
  minimumSeconds: number = 30
): number {
  // Support ISO string or native date and force to specific timezone
  const parsedDateToCompare =
    typeof dateToCompare === 'string'
      ? DateTime.fromISO(dateToCompare)
      : DateTime.fromJSDate(dateToCompare);

  if (!parsedDateToCompare.isValid) {
    return minimumSeconds;
  }

  // Work in the target timezone with Luxon. (Converting back to a JS Date and using
  // getHours() would read the time in the server's timezone, i.e. UTC in production.)
  // Luxon also handles daylight saving changes when moving to the next day.
  const zonedNow = parsedDateToCompare.setZone(timezone);
  let target = zonedNow.set({ hour, minute, second: 0, millisecond: 0 });
  if (target < zonedNow) {
    target = target.plus({ days: 1 });
  }

  const diffSeconds = Math.floor(target.diff(zonedNow, 'seconds').seconds);
  return Math.max(diffSeconds, minimumSeconds);
};

/**
 * Check if prefers reduced motion.  Might not run in browser.
 *
 * TODO: Ideally this is a store that changes if the preference changes.
 */
export const prefersReducedMotion =
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)')?.matches;

/**
 * Client-side set cookie method with options
 */
export function setCookie(
  name: string,
  value: string,
  options: Record<string, Date | string> = {}
) {
  // If not client side
  if (typeof document === 'undefined') {
    return;
  }

  // Default options
  options = {
    path: '/',
    ...options,
    expires: options.expires instanceof Date ? options.expires.toUTCString() : options.expires
  };

  // Value
  let updatedCookie = encodeURIComponent(name) + '=' + encodeURIComponent(value);

  // Options
  for (const [key, value] of Object.entries(options)) {
    updatedCookie = value ? `${updatedCookie}; ${key}=${value}` : updatedCookie;
  }

  document.cookie = updatedCookie;
}

/**
 * Client-side check if a cookie value is set
 */
export async function cookieHasValue(name: string) {
  // If not client side
  if (typeof document === 'undefined') {
    return;
  }

  return document.cookie.split(';').some((item) => item.trim().startsWith(`${name}=`));
}

/**
 * Make a value into a Promise or just pass through if Promise
 */
export function makePromise<T>(value: T | Promise<T>): Promise<T> {
  return value instanceof Promise
    ? value
    : new Promise((resolve) => {
        resolve(value);
      });
}

/**
 * Get the hours and minutes for cache invalidation
 */
export function hoursAndMinutesForCacheInvalidation() {
  return {
    hour: collectionHour + 3,
    minute: collectionMinute
  };
}

/**
 * Calculates how many seconds to when we expect new data to
 * be in the system
 */
export function secondsToCacheInvalidation() {
  const { hour, minute } = hoursAndMinutesForCacheInvalidation();
  return secondsToZonedTime(hour, minute, collectionTimezone);
}

/**
 * Output date for cache
 */
export function dateForCacheInvalidation() {
  return DateTime.now().plus({ seconds: secondsToCacheInvalidation() }).toJSDate();
}

/**
 * Determine if file is spend plan
 */
export function isSpendPlanFile(file: filesSelect): boolean {
  return file.fileType === apportionmentTypeSpendPlan;
}

/**
 * Parse a 1-indexed page number from a URL search param, clamping invalid,
 * missing, non-integer, or non-positive values to page 1.
 */
export function parsePageIndex(value: string | null): number {
  const parsed = value ? Number(value) : NaN;
  return Number.isInteger(parsed) && parsed >= 1 ? parsed : 1;
}

/**
 * Parse a page size from a URL search param, clamping to [1, maxSize] and
 * falling back to defaultSize for invalid, missing, or non-positive values.
 */
export function parsePageSize(value: string | null, defaultSize: number, maxSize: number): number {
  const parsed = value ? Number(value) : NaN;
  return Number.isInteger(parsed) && parsed >= 1 ? Math.min(parsed, maxSize) : defaultSize;
}

/**
 * Parse request data that could be either JSON or form data.
 */
export async function parseRequestData(request: Request): Promise<Record<string, unknown> | null> {
  const contentType = request.headers.get('content-type') || '';

  // Handle with header or with a starting '{'
  if (
    contentType.includes('application/json') ||
    (await request.clone().text()).trim().startsWith('{')
  ) {
    // Returns a JavaScript object
    return await request.json();
  }

  if (
    contentType.includes('multipart/form-data') ||
    contentType.includes('application/x-www-form-urlencoded')
  ) {
    // Returns a FormData object
    const formData = await request.formData();
    // Convert to a plain object for easier manipulation
    return Object.fromEntries(formData.entries());
  }

  return null;
}

/**
 * Parse a comma-separated `include` URL search param, e.g. `tafs,footnotes`.
 *
 * @param value - The param value.  Missing, empty, or `all` means every value.
 * @param allowed - The values that may be included.
 * @returns The included values, or null if any value is not allowed.
 */
export function parseInclude<TValue extends string>(
  value: string | null,
  allowed: readonly TValue[]
): TValue[] | null {
  const values = (value ?? '')
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean);
  if (!values.length || values.includes('all')) {
    return [...allowed];
  }
  return values.every((v): v is TValue => (allowed as readonly string[]).includes(v))
    ? uniq(values)
    : null;
}
