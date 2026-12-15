import { describe, expect, it } from 'vitest';
import {
  compareTafsFootnotes,
  compareTafsLines,
  filterIterationChanges,
  previousIteration
} from './iterations';

describe('previousIteration', () => {
  const iterations = [
    { iteration: 4, fileId: 'd' },
    { iteration: 1, fileId: 'a' },
    { iteration: 2, fileId: 'b' }
  ];

  it('finds the next lower iteration that exists, in any order', () => {
    expect(previousIteration(iterations, 2)?.fileId).toBe('a');
    // Iteration 3 is missing from the data
    expect(previousIteration(iterations, 4)?.fileId).toBe('b');
  });

  it('has none for the first iteration or one not in the list', () => {
    expect(previousIteration(iterations, 1)).toBeUndefined();
    expect(previousIteration(iterations, 3)).toBeUndefined();
  });
});

describe('compareTafsLines', () => {
  const line = (
    lineNumber: string,
    approvedAmount: number | null,
    lineSplit: string | null = null
  ) => ({
    lineNumber,
    lineSplit,
    approvedAmount
  });

  it('matches lines by number and split and reports each change', () => {
    const rows = compareTafsLines(
      [line('1000', 100), line('1000', 5, 'A'), line('2000', 50), line('4000', null)],
      [line('1000', 150), line('1000', 5, 'A'), line('3000', 25), line('4000', 0)]
    );
    expect(rows.map((r) => [r.key, r.previousAmount, r.currentAmount, r.change, r.status])).toEqual(
      [
        ['1000 null', 100, 150, 50, 'changed'],
        ['1000 A', 5, 5, 0, 'unchanged'],
        ['3000 null', 0, 25, 25, 'added'],
        ['2000 null', 50, 0, -50, 'removed'],
        // A missing amount counts as 0, as on the file page
        ['4000 null', 0, 0, 0, 'unchanged']
      ]
    );
    // `line` is the current line, or the previous one when removed
    expect(rows[3].line).toEqual(line('2000', 50));
  });

  // Same order as the file page has always used: a removed line takes its
  // position in the previous iteration, after the current line at that position
  it('places removed lines by their position in the previous iteration', () => {
    const rows = compareTafsLines(
      [line('1000', 1), line('1500', 1), line('2000', 1)],
      [line('1000', 1), line('2000', 1)]
    );
    expect(rows.map((r) => r.key)).toEqual(['1000 null', '2000 null', '1500 null']);
  });

  it('uses the last of repeated line numbers, and treats all lines as added with no previous', () => {
    const rows = compareTafsLines(undefined, [line('1000', 1), line('1000', 2)]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ currentAmount: 2, status: 'added' });
  });
});

describe('compareTafsFootnotes', () => {
  const lineWith = (...notes: [string, string | null][]) => ({
    footnotes: notes.map(([footnoteNumber, footnoteText]) => ({ footnoteNumber, footnoteText }))
  });

  it('compares unique footnotes across lines by number, ignoring whitespace', () => {
    const rows = compareTafsFootnotes(
      [
        lineWith(['A1', 'Hold  funds.'], ['A2', 'Old text.']),
        lineWith(['A1', 'Hold  funds.'], ['B1', 'Gone.'])
      ],
      [lineWith(['A10', 'Added.'], ['A1', 'Hold\nfunds. ']), lineWith(['A2', 'New text.'])]
    );
    expect(rows).toEqual([
      {
        footnoteNumber: 'A1',
        previousText: 'Hold  funds.',
        currentText: 'Hold\nfunds. ',
        status: 'unchanged'
      },
      {
        footnoteNumber: 'A2',
        previousText: 'Old text.',
        currentText: 'New text.',
        status: 'changed'
      },
      // Natural order: A10 after A2
      { footnoteNumber: 'A10', previousText: null, currentText: 'Added.', status: 'added' },
      { footnoteNumber: 'B1', previousText: 'Gone.', currentText: null, status: 'removed' }
    ]);
  });

  it('treats all footnotes as added with no previous iteration', () => {
    expect(compareTafsFootnotes(undefined, [lineWith(['A1', 'Text.'])])).toEqual([
      { footnoteNumber: 'A1', previousText: null, currentText: 'Text.', status: 'added' }
    ]);
  });
});

describe('filterIterationChanges', () => {
  const tafs = [
    {
      tafsId: '070-0613-2026',
      tafsFormattedId: '070-0613 2026',
      summary: { lines: 2 },
      lines: [{ status: 'changed' as const }, { status: 'unchanged' as const }],
      footnotes: [{ status: 'unchanged' as const }]
    },
    // No previous iteration
    { tafsId: '070-0700-2026', tafsFormattedId: null, summary: null, lines: null, footnotes: null }
  ];

  it('leaves out unchanged rows by default and keeps summaries and nulls', () => {
    const [first, second] = filterIterationChanges(tafs);
    expect(first).toMatchObject({
      summary: { lines: 2 },
      lines: [{ status: 'changed' }],
      footnotes: []
    });
    expect(second).toMatchObject({ lines: null, footnotes: null });
    expect(filterIterationChanges(tafs, { includeUnchanged: true })[0].lines).toHaveLength(2);
  });

  it('filters to one TAFS by id or formatted id, and to the included parts', () => {
    expect(filterIterationChanges(tafs, { tafsId: '070-0613 2026' })).toHaveLength(1);
    expect(filterIterationChanges(tafs, { tafsId: '070-0700-2026' })).toHaveLength(1);
    const [first] = filterIterationChanges(tafs, { include: ['footnotes'] });
    expect(first).not.toHaveProperty('lines');
    expect(first).toHaveProperty('footnotes');
  });
});
