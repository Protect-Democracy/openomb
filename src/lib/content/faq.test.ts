import { describe, expect, it } from 'vitest';
import { faqAsText, faqPath, faqs, findFaqs } from './faq';

describe('faqAsText', () => {
  it('converts links to "text (absolute url)"', () => {
    expect(
      faqAsText(
        '<p>See <a href="/search" target="_blank">our search page</a> and <a href="https://example.com/x">https://example.com/x</a>.</p>',
        'https://openomb.org'
      )
    ).toBe('See our search page (https://openomb.org/search) and https://example.com/x.');
  });

  it('converts lists and paragraphs to lines', () => {
    expect(
      faqAsText('<p>Intro</p><ul><li>One</li><li><strong>Two</strong></li></ul><p>End</p>')
    ).toBe('Intro\n\n- One\n- Two\n\nEnd');
  });

  it('decodes entities', () => {
    expect(faqAsText('OMB&apos;s &ldquo;iteration&rdquo; &mdash; &amp;')).toBe(
      "OMB's “iteration” — &"
    );
  });

  it('turns embedded videos into links', () => {
    expect(
      faqAsText('<iframe src="https://www.youtube.com/embed/abc" title="video"></iframe>')
    ).toBe('(Video: https://www.youtube.com/embed/abc)');
  });

  it('leaves no tags or entities in any FAQ', () => {
    for (const faq of faqs) {
      const text = `${faqAsText(faq.question)} ${faqAsText(faq.answer)}`;
      expect(text, faq.id).not.toMatch(/<[a-z/][^>]*>/i);
      expect(text, faq.id).not.toMatch(/&[a-z#0-9]+;/i);
      expect(text.length, faq.id).toBeGreaterThan(0);
    }
  });
});

describe('faqPath', () => {
  it('links to the FAQ anchor used by the FAQ page', () => {
    expect(faqPath('what-is-apportionment')).toBe('/faq#faq-what-is-apportionment');
  });
});

describe('findFaqs', () => {
  it('has unique ids', () => {
    expect(new Set(faqs.map((f) => f.id)).size).toBe(faqs.length);
  });

  it('finds by id', () => {
    expect(findFaqs({ id: 'what-is-tas-tafs' }).map((f) => f.id)).toEqual(['what-is-tas-tafs']);
    expect(findFaqs({ id: 'nope' })).toEqual([]);
  });

  it('ranks question matches first', () => {
    expect(findFaqs({ query: 'What is an apportionment?' })[0].id).toBe('what-is-apportionment');
    expect(findFaqs({ query: 'iteration' })[0].id).toBe('apportionment-iteration');
    expect(findFaqs({ query: 'continuing resolution' })[0].id).toBe('continuing-resolutions');
  });

  it('returns everything for empty or stop-word-only queries', () => {
    expect(findFaqs()).toHaveLength(faqs.length);
    expect(findFaqs({ query: 'what is the' })).toHaveLength(faqs.length);
  });

  it('returns nothing when no words match', () => {
    expect(findFaqs({ query: 'zzzqqq' })).toEqual([]);
  });
});
