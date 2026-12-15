import { describe, expect, it } from 'vitest';
import { DateTime } from 'luxon';
import { findNewAccounts, groupTafsByAccount, parseNewAccountsSince } from './accounts';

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

describe('findNewAccounts', () => {
  const account = (
    accountTitleId: string,
    firstApproved: string | null,
    treasuryAccountIds: string[],
    { agencyId = 'agency-a', bureauId = 'bureau-a', lastApproved = firstApproved } = {}
  ) => ({
    budgetAgencyTitle: agencyId,
    budgetAgencyTitleId: agencyId,
    budgetBureauTitle: bureauId,
    budgetBureauTitleId: bureauId,
    accountTitle: accountTitleId,
    accountTitleId,
    treasuryAccountIds,
    firstApproved: firstApproved ? new Date(firstApproved) : null,
    lastApproved: lastApproved ? new Date(lastApproved) : null,
    firstFileId: `${accountTitleId}-file`,
    fileCount: 2
  });

  const rows = [
    account('start', '2022-03-15T00:00:00.000Z', ['001-0001']),
    account('older-name', '2022-04-01T00:00:00.000Z', ['001-0002'], {
      lastApproved: '2023-01-01T00:00:00.000Z'
    }),
    account('old-name', '2022-05-01T00:00:00.000Z', ['001-0002'], {
      lastApproved: '2024-01-01T00:00:00.000Z'
    }),
    account('renamed', '2025-06-01T00:00:00.000Z', ['001-0002']),
    account('other-agency', '2025-07-01T00:00:00.000Z', ['002-0001'], {
      agencyId: 'agency-b',
      bureauId: 'bureau-b'
    }),
    account('no-date', null, ['003-0001'])
  ];

  it('sets the baseline a year after the data starts and moves an early since up to it', () => {
    const found = findNewAccounts(rows, { since: new Date('2020-01-01T00:00:00.000Z') });
    expect(found.baseline).toBe('2023-03-15T00:00:00.000Z');
    expect(found.since).toBe('2023-03-15T00:00:00.000Z');
    expect(found.accounts.map((a) => a.accountId)).toEqual(['other-agency', 'renamed']);
  });

  it('keeps a later since and filters by agency and bureau', () => {
    const since = new Date('2025-06-15T00:00:00.000Z');
    expect(findNewAccounts(rows, { since }).accounts.map((a) => a.accountId)).toEqual([
      'other-agency'
    ]);
    expect(
      findNewAccounts(rows, { since: new Date(0), agencyId: 'agency-a' }).accounts.map(
        (a) => a.accountId
      )
    ).toEqual(['renamed']);
    expect(
      findNewAccounts(rows, { since: new Date(0), agencyId: 'agency-a', bureauId: 'nope' }).accounts
    ).toEqual([]);
  });

  it('flags the most recently approved earlier account with the same Treasury code', () => {
    const renamed = findNewAccounts(rows, { since: new Date(0) }).accounts.find(
      (a) => a.accountId === 'renamed'
    );
    expect(renamed).toMatchObject({
      firstApproved: '2025-06-01T00:00:00.000Z',
      firstFileId: 'renamed-file',
      fileCount: 2,
      possiblyRenamedFrom: {
        accountId: 'old-name',
        agencyId: 'agency-a',
        lastApproved: '2024-01-01T00:00:00.000Z'
      }
    });
  });

  it('handles no approved accounts', () => {
    expect(findNewAccounts([], { since: new Date() })).toEqual({
      baseline: null,
      since: null,
      accounts: []
    });
  });
});

describe('parseNewAccountsSince', () => {
  const now = DateTime.fromISO('2026-12-15T12:00:00.000Z', { zone: 'utc' });

  it('defaults to 90 days ago', () => {
    expect(parseNewAccountsSince(undefined, now)?.toISOString()).toBe('2026-09-16T12:00:00.000Z');
  });

  it('parses dates as UTC midnight and rejects invalid ones', () => {
    expect(parseNewAccountsSince('2026-01-31', now)?.toISOString()).toBe(
      '2026-01-31T00:00:00.000Z'
    );
    expect(parseNewAccountsSince('2026-13-45', now)).toBeNull();
    expect(parseNewAccountsSince('Jan 2026', now)).toBeNull();
  });
});
