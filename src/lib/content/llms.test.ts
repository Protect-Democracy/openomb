import { describe, expect, it } from 'vitest';
import { llmsTxt } from './llms';

describe('llmsTxt', () => {
  const origin = 'https://openomb.example';

  it('follows the llms.txt layout: title, summary, then link sections', () => {
    const text = llmsTxt({ origin, mcpEnabled: false });
    expect(text).toMatch(/^# OpenOMB\n\n> .+/);
    expect(text).toMatch(/^## API$/m);
    expect(text).toMatch(/^## Optional$/m);
    expect(text.endsWith('\n')).toBe(true);
  });

  it('uses absolute links on the given origin', () => {
    const text = llmsTxt({ origin, mcpEnabled: false });
    expect(text).toContain(`(${origin}/api/v1/status)`);
    expect(text).toContain(`(${origin}/developers)`);

    // Every Markdown link points to the origin
    const links = [...text.matchAll(/\]\(([^)]+)\)/g)].map((match) => match[1]);
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) {
      expect(link.startsWith(`${origin}/`)).toBe(true);
    }
  });

  it('only lists the MCP server when it is enabled', () => {
    const disabled = llmsTxt({ origin, mcpEnabled: false });
    expect(disabled).not.toContain('## MCP server');
    expect(disabled).not.toContain('/mcp');
    expect(disabled).not.toContain('MCP server rather');

    const enabled = llmsTxt({ origin, mcpEnabled: true });
    expect(enabled).toContain('## MCP server (beta)');
    expect(enabled).toContain(`(${origin}/mcp)`);
    expect(enabled).toContain(`(${origin}/developers#ai-assistants)`);
    expect(enabled).toContain('or the MCP server rather than crawling');
  });
});
