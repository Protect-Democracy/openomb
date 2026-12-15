/**
 * Tests for tafs.ts
 */

// Dependencies
import { expect, test, describe, beforeEach, afterEach } from 'vitest';
import { createIsolatedDb } from '$tests/helpers/db';
import { db } from '$db/connection';
import { files } from '$schema/files';
import { tafs } from '$schema/tafs';
import { apportionmentTypeStandard } from '$config/files';
import { accountsFirstApproved } from './tafs';

describe('accountsFirstApproved()', () => {
  let dbSetup: Awaited<ReturnType<typeof createIsolatedDb>>;

  const file = (fileId: string, approvalTimestamp: Date | null) => ({
    fileId,
    fileType: apportionmentTypeStandard,
    folder: 'Agency',
    folderId: 'agency',
    sourceUrl: `http://example.com/${fileId}.json`,
    approvalTimestamp
  });
  const tafsRow = (fileId: string, tafsId: string, accountId: string, accountTitle: string) => ({
    fileId,
    tafsId,
    iteration: 1,
    fiscalYear: 2025,
    cgacAgency: '001',
    cgacAcct: accountId.slice(4),
    accountId,
    budgetAgencyTitle: 'Agency',
    budgetAgencyTitleId: 'agency',
    budgetBureauTitle: 'Bureau',
    budgetBureauTitleId: 'bureau',
    accountTitle,
    accountTitleId: accountTitle.toLowerCase()
  });

  beforeEach(async () => {
    dbSetup = await createIsolatedDb();
    await db
      .insert(files)
      .values([
        file('later', new Date('2025-03-01T00:00:00.000Z')),
        file('earlier', new Date('2025-01-01T00:00:00.000Z')),
        file('spend-plan', null)
      ]);
    await db.insert(tafs).values([
      tafsRow('later', '001-0001-a', '001-0001', 'Operations'),
      tafsRow('earlier', '001-0001-b', '001-0002', 'Operations'),
      // Files without an approval date are left out
      tafsRow('spend-plan', '001-0003', '001-0003', 'Unapproved')
    ]);
  });

  afterEach(async () => {
    await dbSetup.teardown();
  });

  test('groups by account with first and last approval, first file, and Treasury codes', async () => {
    const results = await accountsFirstApproved();
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      budgetAgencyTitleId: 'agency',
      budgetBureauTitleId: 'bureau',
      accountTitleId: 'operations',
      accountTitle: 'Operations',
      firstApproved: new Date('2025-01-01T00:00:00.000Z'),
      lastApproved: new Date('2025-03-01T00:00:00.000Z'),
      firstFileId: 'earlier',
      fileCount: 2
    });
    expect([...(results[0].treasuryAccountIds ?? [])].sort()).toEqual(['001-0001', '001-0002']);
  });
});
