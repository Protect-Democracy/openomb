import { expect, test, describe } from 'vitest';
import { secondsToZonedTime, parsePageIndex, parsePageSize, parseInclude } from './utilities';

// All dates use explicit UTC offsets so results don't depend on the machine's timezone.
const hours = (h: number, m: number = 0) => h * 60 * 60 + m * 60;

describe('secondsToZonedTime()', () => {
  test('uses the given timezone, not the server timezone', () => {
    // Same instant (10:00 UTC): 05:00 in New York, 11:00 in Prague
    expect(secondsToZonedTime(0, 0, 'America/New_York', '2022-01-01T10:00:00Z')).toEqual(hours(19));
    expect(secondsToZonedTime(0, 0, 'Europe/Prague', '2022-01-01T10:00:00Z')).toEqual(hours(13));
  });

  test('production cache invalidation case: 5am New York', () => {
    // Midnight EST is 05:00 UTC. Reading the hour in UTC would wrongly say "it's 5am now".
    expect(secondsToZonedTime(5, 0, 'America/New_York', '2025-11-12T05:00:00Z')).toEqual(hours(5));
    expect(secondsToZonedTime(5, 0, 'America/New_York', new Date('2025-11-12T05:00:00Z'))).toEqual(
      hours(5)
    );
  });

  test('differences with minutes', () => {
    // 01:10 in Prague (UTC+1)
    expect(secondsToZonedTime(4, 15, 'Europe/Prague', '2023-01-01T00:10:00Z')).toEqual(hours(3, 5));
    // 18:50 in Bissau (UTC+0), so the target is the next day
    expect(secondsToZonedTime(15, 30, 'Africa/Bissau', '2023-12-01T18:50:00Z')).toEqual(
      hours(20, 40)
    );
  });

  test('handles daylight saving time', () => {
    // During daylight time New York is UTC-4, so midnight is 04:00 UTC
    expect(secondsToZonedTime(5, 0, 'America/New_York', '2025-07-01T04:00:00Z')).toEqual(hours(5));

    // Spring forward: clocks jump from 2am to 3am on 2025-03-09, so midnight (EST) to
    // 5am (EDT) is 4 real hours
    expect(secondsToZonedTime(5, 0, 'America/New_York', '2025-03-09T05:00:00Z')).toEqual(hours(4));

    // Fall back: 1am-2am repeats on 2025-11-02, so midnight (EDT) to 5am (EST) is 6 real hours
    expect(secondsToZonedTime(5, 0, 'America/New_York', '2025-11-02T04:00:00Z')).toEqual(hours(6));
  });

  test('minimum value', () => {
    expect(secondsToZonedTime(15, 30, 'Africa/Bissau', '2023-12-01T15:30:00Z')).toEqual(30);
    expect(secondsToZonedTime(15, 30, 'Africa/Bissau', '2023-12-01T15:30:00Z', 40)).toEqual(40);
    expect(secondsToZonedTime(15, 30, 'Africa/Bissau', 'inparsable', 40)).toEqual(40);
  });
});

describe('parsePageIndex()', () => {
  test('parses valid page numbers', () => {
    expect(parsePageIndex('1')).toEqual(1);
    expect(parsePageIndex('3')).toEqual(3);
  });

  // page=0 previously produced a negative OFFSET (e.g. offset=-100 for limit=100),
  // which Postgres rejects with "OFFSET must not be negative", 500ing
  // GET /api/v1/files/search (see PD-APPORTIONMENTS-BROWSER-HD).
  test('clamps invalid or missing values to page 1', () => {
    expect(parsePageIndex('0')).toEqual(1);
    expect(parsePageIndex('-1')).toEqual(1);
    expect(parsePageIndex('-100')).toEqual(1);
    expect(parsePageIndex('abc')).toEqual(1);
    expect(parsePageIndex(null)).toEqual(1);
    expect(parsePageIndex('1.5')).toEqual(1);
  });
});

describe('parsePageSize()', () => {
  test('parses valid sizes within bounds', () => {
    expect(parsePageSize('25', 50, 100)).toEqual(25);
    expect(parsePageSize('100', 50, 100)).toEqual(100);
  });

  test('clamps oversized values to the max', () => {
    expect(parsePageSize('500', 50, 100)).toEqual(100);
  });

  test('falls back to the default for invalid or missing values', () => {
    expect(parsePageSize('0', 50, 100)).toEqual(50);
    expect(parsePageSize('-10', 50, 100)).toEqual(50);
    expect(parsePageSize('abc', 50, 100)).toEqual(50);
    expect(parsePageSize(null, 50, 100)).toEqual(50);
  });
});

describe('parseInclude()', () => {
  const allowed = ['tafs', 'lines', 'footnotes'] as const;

  test('returns every value when missing, empty, or "all"', () => {
    expect(parseInclude(null, allowed)).toEqual(['tafs', 'lines', 'footnotes']);
    expect(parseInclude(' ', allowed)).toEqual(['tafs', 'lines', 'footnotes']);
    expect(parseInclude('lines,all', allowed)).toEqual(['tafs', 'lines', 'footnotes']);
  });

  test('returns the listed values, trimmed and without repeats', () => {
    expect(parseInclude('lines, footnotes,lines', allowed)).toEqual(['lines', 'footnotes']);
  });

  test('returns null for values that are not allowed', () => {
    expect(parseInclude('lines,everything', allowed)).toBeNull();
  });
});
