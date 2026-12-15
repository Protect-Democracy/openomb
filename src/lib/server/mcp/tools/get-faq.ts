/**
 * MCP tool: answer background questions from the OpenOMB FAQ.
 * @module
 */
import * as z from 'zod';
import { faqAsText, faqPath, faqs, findFaqs } from '$lib/content/faq';
import { registerReadOnlyTool } from '../register';

import type { McpServer } from '@modelcontextprotocol/server';
import type { McpToolContext } from '../server';

// A few FAQs are enough to answer a question; the model can ask for more by id
const maxFaqResults = 3;

/**
 * Register the `get_faq` tool.
 */
export function registerGetFaq(server: McpServer, { siteOrigin }: McpToolContext): void {
  const url = (id: string) => new URL(faqPath(id), siteOrigin).toString();
  const faqIndex = () =>
    faqs.map((faq) => ({ id: faq.id, question: faqAsText(faq.question), url: url(faq.id) }));

  registerReadOnlyTool(
    server,
    'get_faq',
    {
      title: 'OpenOMB FAQ',
      description:
        'Look up OpenOMB\'s vetted explanations of apportionment basics: what OMB and apportionments are, how to read an apportionment, footnotes, iterations, the "previously approved" column, who apportions funds, continuing resolutions, TAS/TAFS, where to find spending data, relevant laws, and further reading. Use this before answering definitional or background questions, and cite the returned url. Search with `query` (keywords), or fetch one entry by `id`. With neither, lists all FAQ questions.',
      inputSchema: z.object({
        query: z
          .string()
          .max(200)
          .optional()
          .describe('Keywords, e.g. "iteration" or "continuing resolution".'),
        id: z.string().max(100).optional().describe('Exact FAQ id from a previous result.')
      })
    },
    async ({ query, id }) => {
      if (!query && !id) {
        return { summary: `${faqs.length} FAQ entries are available.`, data: { faqs: faqIndex() } };
      }

      const found = findFaqs({ query, id });
      if (!found.length) {
        // Give the model the full list so it can pick a better match
        return {
          summary: 'No FAQ matched. Here are all FAQ questions; call again with one of these ids.',
          data: { faqs: faqIndex() }
        };
      }

      return {
        summary: `Found ${found.length} matching FAQ entr${found.length === 1 ? 'y' : 'ies'}.`,
        data: {
          faqs: found.slice(0, maxFaqResults).map((faq) => ({
            id: faq.id,
            question: faqAsText(faq.question),
            answer: faqAsText(faq.answer),
            url: url(faq.id)
          }))
        }
      };
    }
  );
}
