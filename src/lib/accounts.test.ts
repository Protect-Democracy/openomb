import { describe, expect, it } from 'vitest';
import { groupTafsByAccount } from './accounts';

const row = (tafsId: string, fiscalYear: number, iteration: number, approved: string | null) => ({
  tafsId,
  tafsFormattedId: `${tafsId} formatted`,
  fiscalYear,
  iteration,
  fileId: `${tafsId}-${fiscalYear}-${iteration}`,
  approvalTimestamp: approved ? new Date(approved) : null
});

describe('groupTafsByAccount', () => {
  const rows = [
    row('b', 2026, 2, '2026-03-01T00:00:00.000Z'),
    row('a', 2026, 1, '2025-10-01T00:00:00.000Z'),
    row('a', 2025, 1, '2024-10-01T00:00:00.000Z'),
    row('a', 2026, 2, null),
    row('b', 2026, 1, '2025-11-01T00:00:00.000Z')
  ];

  it('groups by TAFS and fiscal year, sorted, with iterations in order', () => {
    const grouped = groupTafsByAccount(rows);
    expect(grouped.tafs.map((t) => t.tafsId)).toEqual(['a', 'b']);
    expect(grouped.tafs[0].fiscalYears.map((y) => y.fiscalYear)).toEqual([2025, 2026]);
    expect(grouped.tafs[0].fiscalYears[1].iterations).toEqual([
      { iteration: 1, fileId: 'a-2026-1', approvedAt: '2025-10-01T00:00:00.000Z' },
      { iteration: 2, fileId: 'a-2026-2', approvedAt: null }
    ]);
    expect(grouped.tafs[1].fiscalYears[0].iterations.map((i) => i.iteration)).toEqual([1, 2]);
  });

  it('finds first and last approval, ignoring missing dates', () => {
    const grouped = groupTafsByAccount(rows);
    expect(grouped.firstApproved).toBe('2024-10-01T00:00:00.000Z');
    expect(grouped.lastApproved).toBe('2026-03-01T00:00:00.000Z');
  });

  it('filters to one fiscal year but keeps first and last approval across all years', () => {
    const grouped = groupTafsByAccount(rows, { fiscalYear: 2026 });
    expect(grouped.tafs[0].fiscalYears.map((y) => y.fiscalYear)).toEqual([2026]);
    expect(grouped.firstApproved).toBe('2024-10-01T00:00:00.000Z');
  });

  it('handles no rows', () => {
    expect(groupTafsByAccount([])).toEqual({ firstApproved: null, lastApproved: null, tafs: [] });
  });
});
