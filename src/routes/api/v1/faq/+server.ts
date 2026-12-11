// Dependencies
import { json } from '@sveltejs/kit';
import { faqAsText, faqPath, findFaqs } from '$lib/content/faq';

// Types
import type { RequestHandler } from './$types';

/**
 * Frequently asked questions, from the same content as the /faq page.
 *
 * Query parameters:
 * - `id`: Return only the FAQ with this id.
 * - `query`: Keyword search, best matches first.
 *
 * Each result includes the original HTML answer, a plain-text version, and
 * the URL of the FAQ on the website.
 */
export const GET: RequestHandler = async ({ url }) => {
  const id = url.searchParams.get('id')?.trim() || undefined;
  const query = url.searchParams.get('query')?.trim() || undefined;

  const found = findFaqs({ id, query });

  if (id && !found.length) {
    return json({ error: true, status: 404, message: `FAQ not found` }, { status: 404 });
  }

  return json({
    query: { id, query },
    results: found.map((faq) => ({
      id: faq.id,
      question: faqAsText(faq.question),
      answerText: faqAsText(faq.answer),
      answerHtml: faq.answer,
      url: new URL(faqPath(faq.id), url.origin).toString()
    }))
  });
};
