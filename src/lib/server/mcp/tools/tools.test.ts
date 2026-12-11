import { beforeEach, describe, expect, it, vi } from 'vitest';
import { setupTool, testFileRow } from '$tests/helpers/mcp';
import { mcpBetaNotice } from '$lib/content/mcp';
import { fileRecord, mFileDetails, mRecentlyApprovedWithTafs } from '$queries/files';
import { fileSearchWithPaging } from '$queries/search';
import { registerGetFaq } from './get-faq';
import { registerSearchApportionments } from './search-apportionments';
import { registerRecentApportionments } from './recent-apportionments';
import { registerGetApportionment } from './get-apportionment';
import { registerGetApportionmentSource } from './get-apportionment-source';

import type { CallToolResult } from '@modelcontextprotocol/server';

// Tools use the shared query functions; mock them so no database is needed
vi.mock('$queries/files', () => ({
  fileRecord: vi.fn(),
  mFileDetails: vi.fn(),
  mRecentlyApprovedWithTafs: vi.fn()
}));
vi.mock('$queries/search', () => ({ fileSearchWithPaging: vi.fn() }));

const tafsRow = {
  tafsId: '070-0613-2025-2029',
  tafsTableId: '123--070-0613-2025-2029--2--2026',
  tafsFormattedId: '070-0613 2025/2029',
  iteration: 2,
  iterationDescription: 'Reapportionment',
  fiscalYear: 2026,
  accountTitle: 'Operations',
  budgetAgencyTitle: 'Department of Testing',
  budgetBureauTitle: 'Bureau of Tests'
};
const footnote = { footnoteNumber: 'A1', footnoteText: 'Funds on hold until a report.' };

// A file as returned by fileDetails(): TAFS with lines and iterations, plus
// top-level unique footnotes
const fileDetails = {
  ...testFileRow({ sourceText: 'very long text that should not be passed along' }),
  tafs: [
    {
      ...tafsRow,
      iterations: [
        { fileId: '100', iteration: 1, approvalTimestamp: new Date('2025-10-01T00:00:00.000Z') },
        { fileId: '123', iteration: 2, approvalTimestamp: new Date('2026-01-02T00:00:00.000Z') }
      ],
      lines: [
        {
          lineNumber: '6001',
          lineSplit: '',
          lineDescription: 'Apportioned',
          approvedAmount: 1000,
          footnotes: [footnote]
        }
      ]
    }
  ],
  footnotes: [footnote]
};

/** Structured content of a successful result. */
function structured(result: unknown): Record<string, unknown> {
  const r = result as CallToolResult;
  expect(r.isError).toBeFalsy();
  const content = (r.structuredContent ?? {}) as Record<string, unknown>;
  expect(content.notice).toBe(mcpBetaNotice);
  return content;
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe('get_faq', () => {
  it('returns matching FAQ answers as text with links', async () => {
    const tool = setupTool(registerGetFaq);
    const data = structured(await tool.call({ query: 'What is an apportionment?' }));

    const faqs = data.faqs as Record<string, unknown>[];
    expect(faqs[0]).toMatchObject({
      id: 'what-is-apportionment',
      question: 'What is an apportionment?',
      url: 'https://openomb.test/faq#faq-what-is-apportionment'
    });
    expect(faqs[0].answer).toContain('legally binding plan');
    expect(faqs.length).toBeLessThanOrEqual(3);
    expect(tool.config.annotations).toMatchObject({ readOnlyHint: true });
  });

  it('lists all questions when nothing matches', async () => {
    const tool = setupTool(registerGetFaq);
    const data = structured(await tool.call({ query: 'zzzqqq' }));
    const faqs = data.faqs as Record<string, unknown>[];
    expect(faqs.length).toBeGreaterThan(3);
    expect(faqs[0]).not.toHaveProperty('answer');
  });
});

describe('search_apportionments', () => {
  it('maps inputs to search criteria and summarizes results', async () => {
    vi.mocked(fileSearchWithPaging).mockResolvedValue({
      paging: { page: 1, offset: 0, pages: 1, size: 5, count: 1 },
      files: [{ ...testFileRow(), tafs: [tafsRow], footnotes: [footnote] }]
    } as unknown as Awaited<ReturnType<typeof fileSearchWithPaging>>);

    const tool = setupTool(registerSearchApportionments);
    const data = structured(
      await tool.call({
        terms: ['hold'],
        agencyId: 'department-of-testing',
        bureauId: 'bureau-of-tests',
        fiscalYears: [2026],
        sort: 'approved_desc',
        limit: 5
      })
    );

    expect(fileSearchWithPaging).toHaveBeenCalledWith(
      expect.objectContaining({
        term: ['hold'],
        agencyBureau: 'department-of-testing,bureau-of-tests',
        year: [2026]
      }),
      // Default sort is not passed
      { page: 1, size: 5, sort: undefined }
    );

    const files = data.files as Record<string, unknown>[];
    expect(files[0]).toMatchObject({
      fileId: '123',
      title: 'Operations',
      webUrl: 'https://openomb.test/file/123',
      sourceUrl: 'https://omb.example/file.json',
      matchingFootnotes: [{ footnoteNumber: 'A1', text: 'Funds on hold until a report.' }]
    });
  });

  it('defaults to a small first page', async () => {
    vi.mocked(fileSearchWithPaging).mockResolvedValue({
      paging: { page: 1, offset: 0, pages: 0, size: 10, count: 0 },
      files: []
    });

    const tool = setupTool(registerSearchApportionments);
    await tool.call({});
    expect(fileSearchWithPaging).toHaveBeenCalledWith(expect.anything(), {
      page: 1,
      size: 10,
      sort: undefined
    });
  });
});

describe('recent_apportionments', () => {
  it('passes the limit and agency filter, and summarizes files with accounts', async () => {
    vi.mocked(mRecentlyApprovedWithTafs).mockResolvedValue([
      { ...testFileRow(), tafs: [tafsRow] }
    ] as unknown as Awaited<ReturnType<typeof mRecentlyApprovedWithTafs>>);

    const tool = setupTool(registerRecentApportionments);
    const data = structured(await tool.call({ limit: 3, agencyId: 'department-of-testing' }));

    expect(mRecentlyApprovedWithTafs).toHaveBeenCalledWith(3, {
      agencyId: 'department-of-testing',
      bureauId: undefined
    });
    expect((data.files as Record<string, unknown>[])[0]).toMatchObject({
      fileId: '123',
      accounts: [{ account: 'Operations', tafs: '070-0613 2025/2029', iteration: 2 }]
    });
  });

  it('does not query when a bureau is given without an agency', async () => {
    const tool = setupTool(registerRecentApportionments);
    await tool.call({ bureauId: 'bureau-of-tests' });
    expect(mRecentlyApprovedWithTafs).not.toHaveBeenCalled();
  });
});

describe('get_apportionment', () => {
  beforeEach(() => {
    vi.mocked(mFileDetails).mockResolvedValue(
      fileDetails as unknown as Awaited<ReturnType<typeof mFileDetails>>
    );
  });

  it('returns TAFS, iterations, and footnotes without lines by default', async () => {
    const tool = setupTool(registerGetApportionment);
    const data = structured(await tool.call({ fileId: '123' }));

    const result = data.file as Record<string, unknown>;
    expect(result).not.toHaveProperty('accounts');
    expect(JSON.stringify(result)).not.toContain('very long text');

    const tafs = (result.tafs as Record<string, unknown>[])[0];
    expect(tafs).toMatchObject({
      tafs: '070-0613 2025/2029',
      account: 'Operations',
      iteration: 2,
      webUrl: 'https://openomb.test/file/123#tafs_123--070-0613-2025-2029--2--2026'
    });
    expect(tafs.iterations).toEqual([
      expect.objectContaining({ iteration: 1, webUrl: 'https://openomb.test/file/100' }),
      expect.objectContaining({ iteration: 2, webUrl: 'https://openomb.test/file/123' })
    ]);
    expect(tafs.lines).toBeUndefined();
    expect(result.footnotes).toEqual([
      { footnoteNumber: 'A1', text: 'Funds on hold until a report.' }
    ]);
  });

  it('includes lines when asked', async () => {
    const tool = setupTool(registerGetApportionment);
    const data = structured(await tool.call({ fileId: '123', includeLines: true }));
    const tafs = ((data.file as Record<string, unknown>).tafs as Record<string, unknown>[])[0];
    expect(tafs.lines).toEqual([
      {
        lineNumber: '6001',
        lineSplit: null,
        description: 'Apportioned',
        approvedAmount: 1000,
        footnotes: ['A1']
      }
    ]);
  });

  it('returns a tool error for unknown files', async () => {
    vi.mocked(mFileDetails).mockResolvedValue(null);
    const tool = setupTool(registerGetApportionment);
    const result = (await tool.call({ fileId: 'missing' })) as CallToolResult;
    expect(result.isError).toBe(true);
    expect(result.content[0]).toMatchObject({
      type: 'text',
      text: 'No apportionment file found with id "missing".'
    });
  });
});

describe('get_apportionment_source', () => {
  it('returns the parsed OMB JSON', async () => {
    vi.mocked(fileRecord).mockResolvedValue(
      testFileRow({
        sourceData: JSON.stringify({ FileId: 123, ScheduleData: [{ LineDescription: 'X' }] })
      })
    );

    const tool = setupTool(registerGetApportionmentSource);
    const data = structured(await tool.call({ fileId: '123' }));
    expect(fileRecord).toHaveBeenCalledWith('123');
    expect(data).toMatchObject({
      fileId: '123',
      webUrl: 'https://openomb.test/file/123',
      sourceUrl: 'https://omb.example/file.json',
      sourceFormat: 'json',
      sourceKind: 'json',
      truncated: false,
      source: { FileId: 123, ScheduleData: [{ LineDescription: 'X' }] }
    });
  });

  it('returns extracted PDF text for letters and spend plans', async () => {
    vi.mocked(fileRecord).mockResolvedValue(
      testFileRow({
        fileId: 'pdf-abc',
        sourceUrl: 'https://omb.example/letter.pdf',
        pdfUrl: 'https://omb.example/letter.pdf',
        excelUrl: null,
        sourceText: 'Letter text'
      })
    );

    const tool = setupTool(registerGetApportionmentSource);
    const data = structured(await tool.call({ fileId: 'pdf-abc' }));
    expect(data).toMatchObject({
      sourceFormat: 'pdf',
      sourceKind: 'pdf-text',
      source: 'Letter text'
    });
  });

  it('truncates very large sources and says so', async () => {
    vi.mocked(fileRecord).mockResolvedValue(
      testFileRow({ sourceData: `"${'x'.repeat(200_000)}"` })
    );

    const tool = setupTool(registerGetApportionmentSource);
    const data = structured(await tool.call({ fileId: '123' }));
    expect(data.truncated).toBe(true);
    expect((data.source as string).length).toBe(100_000);
  });

  it('handles files with no stored source', async () => {
    vi.mocked(fileRecord).mockResolvedValue(testFileRow());
    const tool = setupTool(registerGetApportionmentSource);
    const data = structured(await tool.call({ fileId: '123' }));
    expect(data).toMatchObject({ source: null, truncated: false });
  });

  it('returns a tool error for unknown files', async () => {
    vi.mocked(fileRecord).mockResolvedValue(null as never);
    const tool = setupTool(registerGetApportionmentSource);
    const result = (await tool.call({ fileId: 'missing' })) as CallToolResult;
    expect(result.isError).toBe(true);
  });
});
