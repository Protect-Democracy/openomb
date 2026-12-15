/**
 * Shaping approval counts for the API and MCP server.
 * @module
 */
import { DateTime } from 'luxon';

export interface MonthlyApprovalCount {
  year: number;
  month: number;
  fileCount: number;
}

/**
 * Normalize monthly counts from `fileCountByMonthByYear()` and keep the months
 * within a date range.  Ranges are by whole month: a start of 2025-03-15
 * includes all of March 2025.
 *
 * @param rows - Counts per year and month (numbers may come back as strings).
 * @param range.startDate - First month to include.
 * @param range.endDate - Last month to include.
 * @returns The months, oldest first, and their total.
 */
export function monthlyApprovalCounts(
  rows: { year: unknown; month: unknown; fileCount: unknown }[],
  range: { startDate?: DateTime; endDate?: DateTime } = {}
): { total: number; months: MonthlyApprovalCount[] } {
  const start = range.startDate?.startOf('month');
  const end = range.endDate?.startOf('month');

  const months = rows
    .map((row) => ({
      year: Number(row.year),
      month: Number(row.month),
      fileCount: Number(row.fileCount)
    }))
    .filter((row) => {
      const month = DateTime.utc(row.year, row.month);
      return (!start || month >= start) && (!end || month <= end);
    })
    .sort((a, b) => a.year - b.year || a.month - b.month);

  return { total: months.reduce((sum, row) => sum + row.fileCount, 0), months };
}
