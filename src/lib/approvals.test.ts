import { describe, expect, it } from 'vitest';
import { DateTime } from 'luxon';
import { monthlyApprovalCounts } from './approvals';

describe('monthlyApprovalCounts', () => {
  // The driver can return numbers as strings, and rows out of order
  const rows = [
    { year: '2025', month: '3', fileCount: '11' },
    { year: 2024, month: 12, fileCount: 2 },
    { year: 2025, month: 1, fileCount: 5 }
  ];
  const utc = (iso: string) => DateTime.fromISO(iso, { zone: 'utc' });

  it('normalizes, sorts, and totals all months by default', () => {
    expect(monthlyApprovalCounts(rows)).toEqual({
      total: 18,
      months: [
        { year: 2024, month: 12, fileCount: 2 },
        { year: 2025, month: 1, fileCount: 5 },
        { year: 2025, month: 3, fileCount: 11 }
      ]
    });
  });

  it('keeps whole months within the date range', () => {
    const counts = monthlyApprovalCounts(rows, {
      startDate: utc('2025-01-31'),
      endDate: utc('2025-03-01')
    });
    expect(counts.total).toBe(16);
    expect(counts.months.map((m) => m.month)).toEqual([1, 3]);
  });
});
