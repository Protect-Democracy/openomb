/**
 * Tests for files.ts
 */

// Dependencies
import { expect, test, describe, beforeEach, afterEach, vi } from 'vitest';
import { createIsolatedDb } from '$tests/helpers/db';
import { db } from '$db/connection';
import { files } from '$schema/files';
import { tafs } from '$schema/tafs';
import { apportionmentTypeStandard } from '$config/files';
import { lines } from '$schema/lines';
import { footnotes } from '$schema/footnotes';
import { clearAll } from '$server/cache';
import { fileDetails, fileIterationChanges, fileTafsFootnotesByIds } from './files';

/**
 * Insert a file with several tafs rows, one per suffix, all sharing the same
 * iteration/fiscal year.
 */
async function insertFileWithTafs(
  fileId: string,
  suffixes: string[],
  { iteration, fiscalYear }: { iteration: number; fiscalYear: number }
) {
  await db.insert(files).values({
    fileId,
    fileType: apportionmentTypeStandard,
    folder: 'Iterations Agency',
    folderId: 'iterations-agency',
    fiscalYear,
    sourceUrl: `http://example.com/${fileId}.json`
  });

  for (const suffix of suffixes) {
    await db.insert(tafs).values({
      fileId,
      tafsId: `900-000${suffix}`,
      tafsTableId: `${fileId}--900-000${suffix}`,
      iteration,
      fiscalYear,
      cgacAgency: '900',
      cgacAcct: `000${suffix}`,
      accountId: `900-000${suffix}`,
      budgetAgencyTitle: 'Iterations Agency',
      budgetAgencyTitleId: 'iterations-agency',
      budgetBureauTitle: 'Iterations Bureau',
      budgetBureauTitleId: 'iterations-bureau'
    });
  }
}

describe('fileDetails() iterations batching', () => {
  let dbSetup: Awaited<ReturnType<typeof createIsolatedDb>>;

  beforeEach(async () => {
    dbSetup = await createIsolatedDb();

    // Prior iteration (iteration 1) and current iteration (iteration 2) of
    // the same three tafsIds, same fiscal year -- gives each tafsId two
    // iterations to aggregate across two files.
    await insertFileWithTafs('iterations-prior-file', ['a', 'b', 'c'], {
      iteration: 1,
      fiscalYear: 2025
    });
    await insertFileWithTafs('iterations-current-file', ['a', 'b', 'c'], {
      iteration: 2,
      fiscalYear: 2025
    });
  });

  afterEach(async () => {
    // Restore unconditionally (not just on the happy path) so a spy from a
    // failing test never leaks captured calls into a later test.
    vi.restoreAllMocks();
    await dbSetup.teardown();
  });

  test('fetches iteration history for all tafs rows with a single query, not one per tafs row', async () => {
    const selectSpy = vi.spyOn(db, 'select');

    const result = await fileDetails('iterations-current-file');

    expect(result?.tafs).toHaveLength(3);

    // Previously this looped one db.select() query per tafs row on the file
    // (an N+1 pattern) -- see PD-APPORTIONMENTS-BROWSER-62/-4C.
    expect(selectSpy).toHaveBeenCalledTimes(1);
  });

  test('does not scale with the number of tafs rows on the file', async () => {
    await insertFileWithTafs('iterations-wide-file', ['a', 'b', 'c', 'd', 'e', 'f'], {
      iteration: 1,
      fiscalYear: 2025
    });

    const selectSpy = vi.spyOn(db, 'select');

    const result = await fileDetails('iterations-wide-file');

    expect(result?.tafs).toHaveLength(6);
    expect(selectSpy).toHaveBeenCalledTimes(1);
  });

  test('groups iterations by the correct tafsId, ordered ascending, without cross-contamination', async () => {
    const result = await fileDetails('iterations-current-file');

    const tafA = result?.tafs?.find((t) => t.tafsId === '900-000a');
    expect(tafA?.iterations?.map((iter) => iter.iteration)).toEqual([1, 2]);
    expect(tafA?.iterations?.every((iter) => iter.tafsId === '900-000a')).toBe(true);

    const tafB = result?.tafs?.find((t) => t.tafsId === '900-000b');
    expect(tafB?.iterations?.map((iter) => iter.iteration)).toEqual([1, 2]);
    expect(tafB?.iterations?.every((iter) => iter.tafsId === '900-000b')).toBe(true);
  });

  test('returns an empty iterations array, with zero extra queries, for a file with no tafs rows', async () => {
    await db.insert(files).values({
      fileId: 'iterations-empty-file',
      fileType: apportionmentTypeStandard,
      folder: 'Iterations Agency',
      folderId: 'iterations-agency',
      fiscalYear: 2025,
      sourceUrl: 'http://example.com/iterations-empty-file.json'
    });

    const selectSpy = vi.spyOn(db, 'select');

    const result = await fileDetails('iterations-empty-file');

    expect(result?.tafs).toEqual([]);
    expect(selectSpy).not.toHaveBeenCalled();
  });

  test("iterations are scoped to the tafs row's own fiscal year", async () => {
    // Same tafsId as the prior/current files above, but a different fiscal
    // year -- must not be pulled into iteration 2025's iteration history.
    await insertFileWithTafs('iterations-other-fy-file', ['a'], {
      iteration: 1,
      fiscalYear: 2024
    });

    const result = await fileDetails('iterations-current-file');

    const tafA = result?.tafs?.find((t) => t.tafsId === '900-000a');
    expect(tafA?.iterations?.map((iter) => iter.fileId)).not.toContain('iterations-other-fy-file');
  });
});

describe('fileTafsFootnotesByIds()', () => {
  let dbSetup: Awaited<ReturnType<typeof createIsolatedDb>>;

  beforeEach(async () => {
    dbSetup = await createIsolatedDb();

    await insertFileWithTafs('batch-file-1', ['a'], { iteration: 1, fiscalYear: 2025 });
    await insertFileWithTafs('batch-file-2', ['b'], { iteration: 1, fiscalYear: 2025 });
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await dbSetup.teardown();
  });

  test('fetches details for multiple files with a single batched query, not one per file', async () => {
    const findFirstSpy = vi.spyOn(db.query.files, 'findFirst');
    const findManySpy = vi.spyOn(db.query.files, 'findMany');

    const result = await fileTafsFootnotesByIds(['batch-file-1', 'batch-file-2']);

    expect(result.size).toBe(2);
    expect(findManySpy).toHaveBeenCalledTimes(1);
    expect(findFirstSpy).not.toHaveBeenCalled();
  });

  test('returns a Map keyed by fileId containing only the requested (found) files', async () => {
    const result = await fileTafsFootnotesByIds(['batch-file-1', 'does-not-exist']);

    expect(Array.from(result.keys())).toEqual(['batch-file-1']);
    expect(result.get('batch-file-1')?.tafs).toHaveLength(1);
  });

  test('dedupes repeated ids without extra queries', async () => {
    const findManySpy = vi.spyOn(db.query.files, 'findMany');

    const result = await fileTafsFootnotesByIds(['batch-file-1', 'batch-file-1', 'batch-file-2']);

    expect(findManySpy).toHaveBeenCalledTimes(1);
    expect(result.size).toBe(2);
  });

  test('returns an empty Map and issues no query for an empty id list', async () => {
    const findManySpy = vi.spyOn(db.query.files, 'findMany');

    const result = await fileTafsFootnotesByIds([]);

    expect(result.size).toBe(0);
    expect(findManySpy).not.toHaveBeenCalled();
  });

  test('omits the per-tafs iterations field present on fileDetails()', async () => {
    const result = await fileTafsFootnotesByIds(['batch-file-1']);

    expect(result.get('batch-file-1')?.tafs?.[0]).not.toHaveProperty('iterations');
  });
});

describe('fileIterationChanges()', () => {
  let dbSetup: Awaited<ReturnType<typeof createIsolatedDb>>;

  /**
   * Insert one iteration of TAFS 900-0001: a file, its TAFS, and lines with
   * footnotes ([lineNumber, amount, footnotes as [number, text]]).
   */
  async function insertIteration(
    fileId: string,
    iteration: number,
    approved: string,
    lineRows: [string, number, [string, string][]][]
  ) {
    await db.insert(files).values({
      fileId,
      fileType: apportionmentTypeStandard,
      folder: 'Changes Agency',
      folderId: 'changes-agency',
      fiscalYear: 2026,
      approvalTimestamp: new Date(approved),
      sourceUrl: `http://example.com/${fileId}.json`
    });
    const tafsTableId = `${fileId}--900-0001`;
    await db.insert(tafs).values({
      fileId,
      tafsId: '900-0001',
      tafsTableId,
      tafsFormattedId: '900-0001 2026',
      iteration,
      fiscalYear: 2026,
      cgacAgency: '900',
      cgacAcct: '0001',
      accountId: '900-0001'
    });
    for (const [lineIndex, [lineNumber, approvedAmount, notes]] of lineRows.entries()) {
      await db.insert(lines).values({
        fileId,
        tafsTableId,
        lineIndex,
        lineNumber,
        lineDescription: `Line ${lineNumber}`,
        approvedAmount
      });
      for (const [footnoteNumber, footnoteText] of notes) {
        await db.insert(footnotes).values({ fileId, lineIndex, footnoteNumber, footnoteText });
      }
    }
  }

  beforeEach(async () => {
    dbSetup = await createIsolatedDb();
    // fileIterationChanges() reads memoized file details
    clearAll();
    await insertIteration('changes-1', 1, '2025-10-01T00:00:00.000Z', [
      ['1000', 100, [['A1', 'Funds  on\nhold.']]],
      ['2000', 50, []]
    ]);
    await insertIteration('changes-2', 2, '2025-12-01T00:00:00.000Z', [
      ['1000', 150, [['A1', 'Funds on hold.']]],
      ['3000', 25, [['B1', 'New condition.']]]
    ]);
  });

  afterEach(async () => {
    await dbSetup.teardown();
  });

  test('compares lines and footnotes with the previous iteration', async () => {
    const changes = await fileIterationChanges('changes-2');
    const [result] = changes?.tafs ?? [];

    expect(result).toMatchObject({
      tafsId: '900-0001',
      iteration: 2,
      previous: { fileId: 'changes-1', iteration: 1 },
      summary: {
        lines: { added: 1, removed: 1, changed: 1, unchanged: 0 },
        footnotes: { added: 1, removed: 0, changed: 0, unchanged: 1 }
      }
    });
    expect(result.lines).toEqual([
      {
        lineNumber: '1000',
        lineSplit: null,
        description: 'Line 1000',
        previousAmount: 100,
        currentAmount: 150,
        change: 50,
        status: 'changed'
      },
      expect.objectContaining({ lineNumber: '3000', previousAmount: null, status: 'added' }),
      expect.objectContaining({
        lineNumber: '2000',
        currentAmount: null,
        change: -50,
        status: 'removed'
      })
    ]);
    expect(result.footnotes).toEqual([
      // Only whitespace differs
      expect.objectContaining({ footnoteNumber: 'A1', status: 'unchanged' }),
      { footnoteNumber: 'B1', previousText: null, currentText: 'New condition.', status: 'added' }
    ]);
  });

  test('has nothing to compare for the first iteration, and null for unknown files', async () => {
    const changes = await fileIterationChanges('changes-1');
    expect(changes?.tafs[0]).toMatchObject({
      previous: null,
      summary: null,
      lines: null,
      footnotes: null
    });
    expect(await fileIterationChanges('nope')).toBeNull();
  });
});
