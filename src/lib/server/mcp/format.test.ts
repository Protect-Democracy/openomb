import { describe, expect, it } from 'vitest';
import { testFileRow, testSiteOrigin } from '$tests/helpers/mcp';
import { sourceFormat, stableStringify, summarizeFile } from './format';

describe('sourceFormat', () => {
  it('detects formats from the URL extension', () => {
    expect(sourceFormat('https://omb.example/a%20b/File%3D1.json')).toBe('json');
    expect(sourceFormat('https://omb.example/Letter.pdf.pdf')).toBe('pdf');
    expect(sourceFormat('https://omb.example/File.XLSX')).toBe('excel');
    expect(sourceFormat('https://omb.example/file')).toBeNull();
    expect(sourceFormat('not a url')).toBeNull();
    expect(sourceFormat(null)).toBeNull();
  });
});

describe('summarizeFile', () => {
  it('summarizes accounts and links to the collected OMB source', () => {
    const summary = summarizeFile(
      {
        ...testFileRow(),
        approverTitleId: 'deputy-director',
        tafs: [
          {
            tafsId: '070-0613-2025-2029',
            tafsFormattedId: '070-0613 2025/2029',
            iteration: 2,
            accountTitle: 'Operations',
            budgetAgencyTitle: 'Department of Testing',
            budgetBureauTitle: 'Bureau of Tests'
          }
        ]
      },
      testSiteOrigin
    );

    expect(summary).toEqual({
      fileId: '123',
      title: 'Operations',
      fileType: 'standard',
      fiscalYear: 2026,
      approvedAt: '2026-01-02T00:00:00.000Z',
      approvedBy: 'Deputy Director',
      approverId: 'deputy-director',
      agencies: ['Department of Testing / Bureau of Tests'],
      accounts: [{ account: 'Operations', tafs: '070-0613 2025/2029', iteration: 2 }],
      webUrl: 'https://openomb.test/file/123',
      // The JSON OpenOMB collected, not the Excel version
      sourceUrl: 'https://omb.example/file.json',
      sourceFormat: 'json',
      excelUrl: 'https://omb.example/file.xlsx'
    });
  });

  it('uses the folder as the agency and the PDF as the source when there are no TAFS', () => {
    const summary = summarizeFile(
      testFileRow({
        fileId: 'pdf-1',
        sourceUrl: '',
        excelUrl: null,
        pdfUrl: 'https://omb.example/letter.pdf'
      }),
      testSiteOrigin
    );

    expect(summary).toMatchObject({
      agencies: ['Department of Testing'],
      accounts: [],
      sourceUrl: 'https://omb.example/letter.pdf',
      sourceFormat: 'pdf',
      excelUrl: null
    });
  });
});

describe('stableStringify', () => {
  it('gives the same string regardless of key order, at any depth', () => {
    expect(stableStringify({ b: 1, a: { d: [2, 1], c: 'x' } })).toBe(
      stableStringify({ a: { c: 'x', d: [2, 1] }, b: 1 })
    );
  });

  it('keeps array order and drops undefined values', () => {
    expect(stableStringify({ a: [2, 1], b: undefined })).toBe('{"a":[2,1]}');
  });
});
