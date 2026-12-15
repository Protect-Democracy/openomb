import { beforeEach, describe, expect, it, vi } from 'vitest';
import { setupTool, testFileRow } from '$tests/helpers/mcp';
import { mcpBetaNotice } from '$lib/content/mcp';
import {
  fileRecord,
  mApprovers,
  approvalCountsByMonth,
  iterationChanges,
  mFileDetails,
  mFileStats,
  mRecentlyApprovedWithTafs
} from '$queries/files';
import { fileSearchWithPaging } from '$queries/search';
import { mLastUpdated } from '$queries/collections';
import { mAgencies, mAgencyDetails, mBureauDetails, mBureausByAgency } from '$queries/agencies';
import {
  mAccountDetails,
  mAccountsByBureau,
  mTafsByAccount,
  mTafsStats,
  newAccounts
} from '$queries/tafs';
import { findNewAccounts } from '$lib/accounts';
import { registerGetFaq } from './get-faq';
import { registerSearchApportionments } from './search-apportionments';
import { registerRecentApportionments } from './recent-apportionments';
import { registerGetApportionment } from './get-apportionment';
import { registerGetApportionmentSource } from './get-apportionment-source';
import { registerGetDataStatus } from './get-data-status';
import { registerBrowseAgencies } from './browse-agencies';
import { registerGetAccount } from './get-account';
import { registerListApprovers } from './list-approvers';
import { registerFindNewAccounts } from './find-new-accounts';
import { registerCountApprovals } from './count-approvals';
import { registerGetApportionmentChanges } from './get-apportionment-changes';

import type { CallToolResult } from '@modelcontextprotocol/server';

// Tools use the shared query functions; mock them so no database is needed
vi.mock('$queries/files', () => ({
  fileRecord: vi.fn(),
  mApprovers: vi.fn(),
  approvalCountsByMonth: vi.fn(),
  iterationChanges: vi.fn(),
  mFileDetails: vi.fn(),
  mFileStats: vi.fn(),
  mRecentlyApprovedWithTafs: vi.fn()
}));
vi.mock('$queries/search', () => ({ fileSearchWithPaging: vi.fn() }));
vi.mock('$queries/collections', () => ({ mLastUpdated: vi.fn() }));
vi.mock('$queries/agencies', () => ({
  mAgencies: vi.fn(),
  mAgencyDetails: vi.fn(),
  mBureauDetails: vi.fn(),
  mBureausByAgency: vi.fn()
}));
vi.mock('$queries/tafs', () => ({
  mAccountDetails: vi.fn(),
  mAccountsByBureau: vi.fn(),
  mTafsByAccount: vi.fn(),
  mTafsStats: vi.fn(),
  newAccounts: vi.fn()
}));

const lastCollection = new Date('2026-12-10T07:00:00.000Z');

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
  // Every successful result carries cache details for local saving
  expect(content.cache).toMatchObject({
    key: expect.stringMatching(/^[0-9a-f]{16}$/),
    dataAsOf: lastCollection.toISOString(),
    validUntil: expect.any(String)
  });
  return content;
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(mLastUpdated).mockResolvedValue({
    complete: lastCollection
  } as unknown as Awaited<ReturnType<typeof mLastUpdated>>);
});

describe('shared tool behavior', () => {
  it('gives equal cache keys for equal calls, whatever the argument order', async () => {
    const tool = setupTool(registerGetFaq);
    const a = structured(await tool.call({ query: 'iteration', id: undefined }));
    const b = structured(await tool.call({ query: 'iteration' }));
    const c = structured(await tool.call({ query: 'footnote' }));

    const keyA = (a.cache as Record<string, unknown>).key;
    expect((b.cache as Record<string, unknown>).key).toBe(keyA);
    expect((c.cache as Record<string, unknown>).key).not.toBe(keyA);
    // Arguments are echoed (without undefined values) so clients can index them
    expect(a.cache).toMatchObject({ tool: 'get_faq', args: { query: 'iteration' } });
  });

  it('changes the cache key when the data is updated', async () => {
    const tool = setupTool(registerGetFaq);
    const before = structured(await tool.call({ query: 'iteration' }));

    const later = new Date('2026-12-11T07:00:00.000Z');
    vi.mocked(mLastUpdated).mockResolvedValue({
      complete: later
    } as unknown as Awaited<ReturnType<typeof mLastUpdated>>);
    const r = (await tool.call({ query: 'iteration' })) as CallToolResult;
    const cache = (r.structuredContent as Record<string, Record<string, unknown>>).cache;

    expect(cache.dataAsOf).toBe(later.toISOString());
    expect(cache.key).not.toBe((before.cache as Record<string, unknown>).key);
  });

  it('marks every tool read-only', () => {
    for (const register of [
      registerGetFaq,
      registerSearchApportionments,
      registerRecentApportionments,
      registerGetApportionment,
      registerGetApportionmentSource,
      registerGetDataStatus,
      registerBrowseAgencies,
      registerGetAccount,
      registerListApprovers,
      registerFindNewAccounts,
      registerCountApprovals,
      registerGetApportionmentChanges
    ]) {
      expect(setupTool(register).config.annotations).toEqual({
        readOnlyHint: true,
        openWorldHint: false
      });
    }
  });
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
    const data = structured(await tool.call({ fileId: '123', include: ['lines'] }));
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

describe('search_apportionments approver filter', () => {
  it('passes approver ids to the search criteria', async () => {
    vi.mocked(fileSearchWithPaging).mockResolvedValue({
      paging: { page: 1, offset: 0, pages: 0, size: 10, count: 0 },
      files: []
    });

    const tool = setupTool(registerSearchApportionments);
    structured(await tool.call({ approver: ['deputy-director'] }));
    expect(fileSearchWithPaging).toHaveBeenCalledWith(
      expect.objectContaining({ approver: ['deputy-director'] }),
      expect.anything()
    );
  });

  it('returns a tool error for a bureau without an agency', async () => {
    const tool = setupTool(registerSearchApportionments);
    const result = (await tool.call({ bureauId: 'bureau-of-tests' })) as CallToolResult;
    expect(result.isError).toBe(true);
    expect(fileSearchWithPaging).not.toHaveBeenCalled();
  });
});

describe('get_data_status', () => {
  it('returns freshness and counts', async () => {
    vi.mocked(mTafsStats).mockResolvedValue({ totalAccounts: 1500, averageIterations: '3.456' });
    vi.mocked(mFileStats).mockResolvedValue({
      filesApprovedThisWeek: 10,
      filesApprovedPastWeek: 12,
      filesApprovedThisMonth: 40,
      filesCurrentFiscalYear: 900
    });

    const tool = setupTool(registerGetDataStatus);
    const data = structured(await tool.call({}));
    expect(data.status).toMatchObject({
      lastUpdated: lastCollection.toISOString(),
      nextExpectedUpdate: expect.any(String),
      counts: { accounts: 1500, averageIterationsPerTafsYear: 3.5, filesApprovedThisWeek: 10 }
    });
  });
});

describe('browse_agencies', () => {
  it('lists agencies, filtered by a title query', async () => {
    vi.mocked(mAgencies).mockResolvedValue([
      {
        budgetAgencyTitle: 'Department of Homeland Security',
        budgetAgencyTitleId: 'department-of-homeland-security',
        fileCount: 900,
        latestApprovalTimestamp: '2026-12-01 12:00:00'
      },
      {
        budgetAgencyTitle: 'Department of Testing',
        budgetAgencyTitleId: 'department-of-testing',
        fileCount: 5,
        latestApprovalTimestamp: null
      }
    ] as unknown as Awaited<ReturnType<typeof mAgencies>>);

    const tool = setupTool(registerBrowseAgencies);
    const data = structured(await tool.call({ query: 'homeland' }));
    expect(mAgencies).toHaveBeenCalledWith('names');
    expect(data).toMatchObject({ level: 'agencies', total: 1, truncated: false });
    expect(data.agencies).toEqual([
      {
        id: 'department-of-homeland-security',
        title: 'Department of Homeland Security',
        fileCount: 900,
        latestApproval: new Date('2026-12-01 12:00:00').toISOString(),
        webUrl: 'https://openomb.test/agency/department-of-homeland-security'
      }
    ]);
  });

  it("lists an agency's bureaus", async () => {
    vi.mocked(mAgencyDetails).mockResolvedValue({
      budgetAgencyTitle: 'Department of Testing'
    } as unknown as Awaited<ReturnType<typeof mAgencyDetails>>);
    vi.mocked(mBureausByAgency).mockResolvedValue([
      { budgetBureauTitle: 'Bureau of Tests', budgetBureauTitleId: 'bureau-of-tests', fileCount: 3 }
    ] as unknown as Awaited<ReturnType<typeof mBureausByAgency>>);

    const tool = setupTool(registerBrowseAgencies);
    const data = structured(await tool.call({ agencyId: 'department-of-testing' }));
    expect(data).toMatchObject({ level: 'bureaus', agency: 'Department of Testing' });
    expect(data.bureaus).toEqual([
      {
        id: 'bureau-of-tests',
        title: 'Bureau of Tests',
        fileCount: 3,
        webUrl: 'https://openomb.test/agency/department-of-testing/bureau/bureau-of-tests'
      }
    ]);
  });

  it("lists a bureau's accounts", async () => {
    vi.mocked(mBureauDetails).mockResolvedValue({
      budgetBureauTitle: 'Bureau of Tests',
      budgetAgencyTitle: 'Department of Testing'
    } as unknown as Awaited<ReturnType<typeof mBureauDetails>>);
    vi.mocked(mAccountsByBureau).mockResolvedValue([
      { accountTitle: 'Operations', accountTitleId: 'operations', fileCount: 2 }
    ]);

    const tool = setupTool(registerBrowseAgencies);
    const data = structured(
      await tool.call({ agencyId: 'department-of-testing', bureauId: 'bureau-of-tests' })
    );
    expect(mAccountsByBureau).toHaveBeenCalledWith('department-of-testing', 'bureau-of-tests');
    expect((data.accounts as Record<string, unknown>[])[0]).toMatchObject({
      id: 'operations',
      webUrl:
        'https://openomb.test/agency/department-of-testing/bureau/bureau-of-tests/account/operations'
    });
  });

  it('returns tool errors for unknown ids and a bureau without an agency', async () => {
    const tool = setupTool(registerBrowseAgencies);

    vi.mocked(mAgencyDetails).mockResolvedValue(null);
    expect(((await tool.call({ agencyId: 'nope' })) as CallToolResult).isError).toBe(true);

    vi.mocked(mBureauDetails).mockResolvedValue(null);
    expect(
      ((await tool.call({ agencyId: 'department-of-testing', bureauId: 'nope' })) as CallToolResult)
        .isError
    ).toBe(true);

    expect(((await tool.call({ bureauId: 'bureau-of-tests' })) as CallToolResult).isError).toBe(
      true
    );
  });
});

describe('get_account', () => {
  const ids = {
    agencyId: 'department-of-testing',
    bureauId: 'bureau-of-tests',
    accountId: 'operations'
  };

  it("returns the account's TAFS by fiscal year with links and first/last approval", async () => {
    vi.mocked(mAccountDetails).mockResolvedValue({
      accountTitle: 'Operations',
      accountTitleId: 'operations',
      fileCount: 3,
      bureau: { budgetBureauTitle: 'Bureau of Tests', budgetAgencyTitle: 'Department of Testing' }
    } as unknown as Awaited<ReturnType<typeof mAccountDetails>>);
    vi.mocked(mTafsByAccount).mockResolvedValue([
      {
        tafsId: '070-0613',
        tafsFormattedId: '070-0613 2026',
        fiscalYear: 2026,
        iteration: 2,
        fileId: '200',
        approvalTimestamp: new Date('2026-02-01T00:00:00.000Z')
      },
      {
        tafsId: '070-0613',
        tafsFormattedId: '070-0613 2026',
        fiscalYear: 2026,
        iteration: 1,
        fileId: '100',
        approvalTimestamp: new Date('2025-10-01T00:00:00.000Z')
      }
    ] as unknown as Awaited<ReturnType<typeof mTafsByAccount>>);

    const tool = setupTool(registerGetAccount);
    const data = structured(await tool.call(ids));
    expect(mTafsByAccount).toHaveBeenCalledWith(
      'department-of-testing',
      'bureau-of-tests',
      'operations'
    );
    expect(data.account).toMatchObject({
      title: 'Operations',
      bureau: 'Bureau of Tests',
      firstApproved: '2025-10-01T00:00:00.000Z',
      lastApproved: '2026-02-01T00:00:00.000Z',
      webUrl:
        'https://openomb.test/agency/department-of-testing/bureau/bureau-of-tests/account/operations'
    });
    const tafs = (data.tafs as Record<string, unknown>[])[0];
    expect(tafs).toMatchObject({ tafs: '070-0613 2026' });
    const year = (tafs.fiscalYears as Record<string, unknown>[])[0];
    expect(year).toMatchObject({ fiscalYear: 2026, iterationCount: 2 });
    expect((year.iterations as Record<string, unknown>[]).map((i) => i.iteration)).toEqual([1, 2]);
    expect((year.iterations as Record<string, unknown>[])[0].webUrl).toBe(
      'https://openomb.test/file/100'
    );
  });

  it('returns a tool error for an unknown account', async () => {
    vi.mocked(mAccountDetails).mockResolvedValue(null);
    const tool = setupTool(registerGetAccount);
    expect(((await tool.call(ids)) as CallToolResult).isError).toBe(true);
    expect(mTafsByAccount).not.toHaveBeenCalled();
  });
});

describe('list_approvers', () => {
  it('lists approvers with ids usable in search, filtered by a query', async () => {
    vi.mocked(mApprovers).mockResolvedValue([
      {
        approverTitleId: 'deputy-director',
        approverTitle: 'Deputy Director',
        fileCount: 100,
        latestApprovalTimestamp: new Date('2026-12-01T00:00:00.000Z')
      },
      {
        approverTitleId: 'program-associate-director',
        approverTitle: 'Program Associate Director',
        fileCount: 50,
        latestApprovalTimestamp: null
      }
    ]);

    const tool = setupTool(registerListApprovers);
    const data = structured(await tool.call({ query: 'deputy' }));
    expect(data.approvers).toEqual([
      {
        approverId: 'deputy-director',
        title: 'Deputy Director',
        fileCount: 100,
        latestApproval: '2026-12-01T00:00:00.000Z',
        webUrl: 'https://openomb.test/approver/deputy-director'
      }
    ]);
  });
});

describe('find_new_accounts', () => {
  const account = (
    accountTitleId: string,
    firstApproved: string,
    treasuryAccountIds: string[],
    agencyId = 'department-of-testing'
  ) => ({
    budgetAgencyTitle: 'Department of Testing',
    budgetAgencyTitleId: agencyId,
    budgetBureauTitle: 'Bureau of Tests',
    budgetBureauTitleId: 'bureau-of-tests',
    accountTitle: accountTitleId,
    accountTitleId,
    treasuryAccountIds,
    firstApproved: new Date(firstApproved),
    lastApproved: new Date(firstApproved),
    firstFileId: `${accountTitleId}-file`,
    fileCount: 1
  });

  beforeEach(() => {
    // The shared function, run on these rows instead of the database
    const rows = [
      // The data starts here, so the baseline is a year later (2023-01-01)
      account('old-name', '2022-01-01T00:00:00.000Z', ['070-0613']),
      account('new-name', '2026-06-01T00:00:00.000Z', ['070-0613']),
      account('brand-new', '2026-09-01T00:00:00.000Z', ['070-9999'])
    ];
    vi.mocked(newAccounts).mockImplementation(async (options) => findNewAccounts(rows, options));
  });

  it('lists new accounts with links, flagging possible renames', async () => {
    const tool = setupTool(registerFindNewAccounts);
    const data = structured(await tool.call({ since: '2026-01-01' }));

    expect(data).toMatchObject({
      total: 2,
      truncated: false,
      baseline: '2023-01-01T00:00:00.000Z'
    });
    const [brandNew, renamed] = data.accounts as Record<string, unknown>[];
    expect(brandNew).toMatchObject({
      accountId: 'brand-new',
      possiblyRenamedFrom: null,
      webUrl:
        'https://openomb.test/agency/department-of-testing/bureau/bureau-of-tests/account/brand-new',
      firstFileUrl: 'https://openomb.test/file/brand-new-file'
    });
    expect(renamed.possiblyRenamedFrom).toMatchObject({
      accountId: 'old-name',
      webUrl:
        'https://openomb.test/agency/department-of-testing/bureau/bureau-of-tests/account/old-name'
    });
  });

  it('moves an early since up to the baseline and applies the limit', async () => {
    const tool = setupTool(registerFindNewAccounts);
    const data = structured(await tool.call({ since: '2021-01-01', limit: 1 }));
    expect(data).toMatchObject({ since: '2023-01-01T00:00:00.000Z', total: 2, truncated: true });
    expect(data.accounts).toHaveLength(1);
  });

  it('returns tool errors for a bureau without an agency and an invalid date', async () => {
    const tool = setupTool(registerFindNewAccounts);
    expect(((await tool.call({ bureauId: 'bureau-of-tests' })) as CallToolResult).isError).toBe(
      true
    );
    expect(((await tool.call({ since: '2026-13-45' })) as CallToolResult).isError).toBe(true);
  });
});

describe('count_approvals', () => {
  it('passes filters and the date range to the shared count, and returns it', async () => {
    const counts = { total: 7, months: [{ year: 2025, month: 2, fileCount: 7 }] };
    vi.mocked(approvalCountsByMonth).mockResolvedValue(counts);

    const tool = setupTool(registerCountApprovals);
    const data = structured(
      await tool.call({ agencyId: 'department-of-testing', startDate: '2025-02-15' })
    );
    const [filters, range] = vi.mocked(approvalCountsByMonth).mock.calls[0];
    expect(filters).toEqual({
      agencyId: 'department-of-testing',
      bureauId: undefined,
      approverId: undefined,
      folderId: undefined
    });
    expect(range?.startDate?.toISODate()).toBe('2025-02-15');
    expect(range?.endDate).toBeUndefined();
    expect(data).toMatchObject(counts);
  });

  it('returns a tool error for a bureau without an agency', async () => {
    const tool = setupTool(registerCountApprovals);
    expect(((await tool.call({ bureauId: 'bureau-of-tests' })) as CallToolResult).isError).toBe(
      true
    );
    expect(approvalCountsByMonth).not.toHaveBeenCalled();
  });
});

describe('get_apportionment include', () => {
  it('returns only the file summary, with its accounts, when include is empty', async () => {
    vi.mocked(mFileDetails).mockResolvedValue(
      fileDetails as unknown as Awaited<ReturnType<typeof mFileDetails>>
    );
    const tool = setupTool(registerGetApportionment);
    const file = structured(await tool.call({ fileId: '123', include: [] })).file as Record<
      string,
      unknown
    >;
    expect(file).not.toHaveProperty('tafs');
    expect(file).not.toHaveProperty('footnotes');
    expect(file.accounts).toEqual([
      { account: 'Operations', tafs: '070-0613 2025/2029', iteration: 2 }
    ]);
  });
});

describe('get_apportionment_changes', () => {
  const changes = (lineCount: number) => ({
    fileId: '123',
    approvalTimestamp: new Date('2026-01-02T00:00:00.000Z'),
    tafs: [
      {
        tafsId: '070-0613-2025-2029',
        tafsTableId: '123--070-0613-2025-2029--2--2026',
        tafsFormattedId: '070-0613 2025/2029',
        accountTitle: 'Operations',
        fiscalYear: 2026,
        iteration: 2,
        previous: {
          fileId: '100',
          iteration: 1,
          approvalTimestamp: new Date('2025-10-01T00:00:00.000Z')
        },
        summary: {
          lines: { added: 0, removed: 0, changed: lineCount, unchanged: 0 },
          footnotes: { added: 1, removed: 0, changed: 0, unchanged: 0 }
        },
        lines: Array.from({ length: lineCount }, (_, i) => ({
          lineNumber: String(1000 + i),
          lineSplit: null,
          description: 'Line',
          previousAmount: 1,
          currentAmount: 2,
          change: 1,
          status: 'changed' as const
        })),
        footnotes: [
          {
            footnoteNumber: 'A1',
            previousText: null,
            currentText: 'New.',
            status: 'added' as const
          }
        ]
      }
    ]
  });

  it('returns each TAFS with links to it and the previous iteration', async () => {
    vi.mocked(iterationChanges).mockResolvedValue(changes(2));
    const tool = setupTool(registerGetApportionmentChanges);
    const data = structured(await tool.call({ fileId: '123', tafsId: '070-0613 2025/2029' }));

    expect(iterationChanges).toHaveBeenCalledWith('123', {
      tafsId: '070-0613 2025/2029',
      include: ['lines', 'footnotes'],
      includeUnchanged: false
    });
    const [tafs] = data.tafs as Record<string, unknown>[];
    expect(tafs).toMatchObject({
      tafs: '070-0613 2025/2029',
      webUrl: 'https://openomb.test/file/123#tafs_123--070-0613-2025-2029--2--2026',
      previous: {
        fileId: '100',
        approvedAt: '2025-10-01T00:00:00.000Z',
        webUrl: 'https://openomb.test/file/100'
      },
      truncated: false
    });
    expect(tafs.lines).toHaveLength(2);
    expect(tafs.footnotes).toHaveLength(1);
  });

  it('caps lines per TAFS', async () => {
    vi.mocked(iterationChanges).mockResolvedValue(changes(150));
    const tool = setupTool(registerGetApportionmentChanges);
    const [tafs] = structured(await tool.call({ fileId: '123' })).tafs as Record<string, unknown>[];
    expect(tafs.lines).toHaveLength(100);
    expect(tafs.truncated).toBe(true);
  });

  it('returns tool errors for an unknown file or TAFS', async () => {
    const tool = setupTool(registerGetApportionmentChanges);
    vi.mocked(iterationChanges).mockResolvedValue(null);
    expect(((await tool.call({ fileId: 'nope' })) as CallToolResult).isError).toBe(true);

    vi.mocked(iterationChanges).mockResolvedValue({ ...changes(1), tafs: [] });
    expect(((await tool.call({ fileId: '123', tafsId: 'nope' })) as CallToolResult).isError).toBe(
      true
    );
  });
});
