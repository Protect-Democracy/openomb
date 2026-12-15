/**
 * Comparing an apportionment TAFS (account schedule) with its previous
 * iteration.  Shared by the file page's change column, the API, and the MCP
 * server, so they always agree on what changed.
 * @module
 */
import { sortBy, uniqBy } from 'lodash-es';

export type ChangeStatus = 'added' | 'removed' | 'changed' | 'unchanged';

/**
 * The iteration before the current one: the next lower iteration number that
 * exists for this TAFS (iterations can be missing from the data).
 *
 * @param iterations - The TAFS's iterations in the same fiscal year, in any order.
 * @param currentIteration - The current iteration number.
 * @returns The previous iteration, or undefined if this is the first one or the
 *   current iteration is not in the list.
 */
export function previousIteration<TIteration extends { iteration: number }>(
  iterations: TIteration[],
  currentIteration: number
): TIteration | undefined {
  const sorted = sortBy(iterations, ['iteration']);
  const currentIndex = sorted.findIndex((i) => i.iteration === currentIteration);
  return currentIndex > 0 ? sorted[currentIndex - 1] : undefined;
}

/** The parts of a schedule line used to compare iterations. */
export interface ComparableLine {
  lineNumber: string | null;
  lineSplit: string | null;
  approvedAmount: number | null;
}

export interface LineComparison<TLine extends ComparableLine> {
  /** Line number and split, which identify a line across iterations. */
  key: string;
  previous?: TLine;
  current?: TLine;
  /** The current line, or the previous one if the line was removed. */
  line: TLine;
  /** Amounts, with a missing line or amount counted as 0. */
  previousAmount: number;
  currentAmount: number;
  change: number;
  status: ChangeStatus;
}

/**
 * Match a TAFS's lines with the previous iteration's by line number and split,
 * and compute the change in approved amount.  Missing lines and amounts count
 * as 0, as on the file page.
 *
 * @param previousLines - The previous iteration's lines, or undefined if there
 *   is none (then every line is "added").
 * @param currentLines - The current iteration's lines.
 * @returns One row per line, in the current iteration's order.  A line only in
 *   the previous iteration takes its position there, after the current line at
 *   that position (the order the file page has always used).  If a line number
 *   and split repeat within an iteration, the last one is used.
 */
export function compareTafsLines<TLine extends ComparableLine>(
  previousLines: TLine[] | undefined,
  currentLines: TLine[]
): LineComparison<TLine>[] {
  const rows = new Map<string, { order: number; previous?: TLine; current?: TLine }>();
  const addLines = (lines: TLine[], which: 'previous' | 'current') => {
    lines.forEach((line, index) => {
      const key = `${line.lineNumber} ${line.lineSplit}`;
      const row = rows.get(key) ?? { order: index };
      row[which] = line;
      rows.set(key, row);
    });
  };
  // Current first, so shared lines keep the current iteration's order
  addLines(currentLines, 'current');
  addLines(previousLines ?? [], 'previous');

  return sortBy([...rows.entries()], ([, row]) => row.order).map(([key, row]) => {
    const previousAmount = row.previous?.approvedAmount || 0;
    const currentAmount = row.current?.approvedAmount || 0;
    const change = currentAmount - previousAmount;
    const status: ChangeStatus = !row.previous
      ? 'added'
      : !row.current
        ? 'removed'
        : change !== 0
          ? 'changed'
          : 'unchanged';
    // Every row has at least one of the two lines
    const line = (row.current ?? row.previous) as TLine;
    return { key, ...row, line, previousAmount, currentAmount, change, status };
  });
}

/** The parts of a footnote used to compare iterations. */
export interface ComparableFootnote {
  footnoteNumber: string;
  footnoteText: string | null;
}

export interface FootnoteComparison {
  footnoteNumber: string;
  previousText: string | null;
  currentText: string | null;
  status: ChangeStatus;
}

/**
 * Collapse runs of whitespace, so reflowed text is not reported as a change.
 */
function normalizeFootnoteText(text: string | null): string {
  return (text ?? '').replace(/\s+/g, ' ').trim();
}

/**
 * Compare a TAFS's footnotes with the previous iteration's, by footnote
 * number.  Footnotes are attached to lines, so each list is the unique
 * footnotes across a TAFS's lines.
 *
 * @param previousLines - The previous iteration's lines, or undefined if there
 *   is none (then every footnote is "added").
 * @param currentLines - The current iteration's lines.
 * @returns One row per footnote number, in natural order (A2 before A10).
 *   Differences only in whitespace are "unchanged".
 */
export function compareTafsFootnotes(
  previousLines: { footnotes: ComparableFootnote[] }[] | undefined,
  currentLines: { footnotes: ComparableFootnote[] }[]
): FootnoteComparison[] {
  const byNumber = (lines: { footnotes: ComparableFootnote[] }[] | undefined) =>
    new Map(
      uniqBy(
        (lines ?? []).flatMap((line) => line.footnotes),
        'footnoteNumber'
      ).map((footnote) => [footnote.footnoteNumber, footnote.footnoteText])
    );
  const previous = byNumber(previousLines);
  const current = byNumber(currentLines);

  const numbers = [...new Set([...current.keys(), ...previous.keys()])].sort((a, b) =>
    a.localeCompare(b, undefined, { numeric: true })
  );
  return numbers.map((footnoteNumber) => {
    const previousText = previous.get(footnoteNumber) ?? null;
    const currentText = current.get(footnoteNumber) ?? null;
    const status: ChangeStatus = !previous.has(footnoteNumber)
      ? 'added'
      : !current.has(footnoteNumber)
        ? 'removed'
        : normalizeFootnoteText(previousText) !== normalizeFootnoteText(currentText)
          ? 'changed'
          : 'unchanged';
    return { footnoteNumber, previousText, currentText, status };
  });
}

/** Parts of a file's changes that can be requested. */
export const iterationChangeParts = ['lines', 'footnotes'] as const;
export type IterationChangePart = (typeof iterationChangeParts)[number];

/** One TAFS's changes, as filtered: parts not asked for are left out. */
export type FilteredTafsChanges<TTafs extends { lines: unknown; footnotes: unknown }> = Omit<
  TTafs,
  'lines' | 'footnotes'
> &
  Partial<Pick<TTafs, 'lines' | 'footnotes'>>;

/**
 * Narrow a file's TAFS changes (from `fileIterationChanges()`) to what a
 * caller asked for.  Summaries are kept in full, so callers can tell how much
 * was left out.
 *
 * @param tafs - The file's changes for each TAFS.
 * @param options.tafsId - Only this TAFS (its id or formatted id, e.g.
 *   "070-0613 2025/2029").
 * @param options.include - Which comparisons to keep; both by default.
 * @param options.includeUnchanged - Keep unchanged lines and footnotes.
 */
export function filterIterationChanges<
  TTafs extends {
    tafsId: string;
    tafsFormattedId: string | null;
    lines: { status: ChangeStatus }[] | null;
    footnotes: { status: ChangeStatus }[] | null;
  }
>(
  tafs: TTafs[],
  options: { tafsId?: string; include?: IterationChangePart[]; includeUnchanged?: boolean } = {}
): FilteredTafsChanges<TTafs>[] {
  const include = options.include ?? [...iterationChangeParts];
  // Filtering keeps the rows' type, which TypeScript can't see through the generic
  const keep = <TRows extends { status: ChangeStatus }[] | null>(rows: TRows): TRows =>
    (rows && !options.includeUnchanged
      ? rows.filter((row) => row.status !== 'unchanged')
      : rows) as TRows;

  return tafs
    .filter(
      (t) => !options.tafsId || t.tafsId === options.tafsId || t.tafsFormattedId === options.tafsId
    )
    .map(({ lines, footnotes, ...rest }) => ({
      ...rest,
      ...(include.includes('lines') && { lines: keep(lines) }),
      ...(include.includes('footnotes') && { footnotes: keep(footnotes) })
    }));
}
