/**
 * Registering OpenOMB MCP tools.
 *
 * Every tool goes through `registerReadOnlyTool()`, which:
 * - marks the tool read-only (the server must never change data; see
 *   docs/MCP.md), so no tool can forget the annotations, and
 * - turns the tool's `{ summary, data }` into a result with the beta notice
 *   and cache details (`toolResult()` / `toolCacheInfo()` in `./format`).
 * @module
 */
import { toolCacheInfo, toolResult } from './format';

import type * as z from 'zod';
import type {
  CallToolResult,
  McpServer,
  StandardSchemaWithJSON,
  ToolCallback
} from '@modelcontextprotocol/server';

/**
 * What a tool handler returns on success; errors use `toolError()`.
 */
export interface ToolSuccess {
  /** One or two sentences describing the result. */
  summary: string;
  /** Result data (must be JSON serializable). */
  data: Record<string, unknown>;
}

const readOnlyAnnotations = { readOnlyHint: true, openWorldHint: false } as const;

/**
 * Register a read-only tool.
 *
 * @param server - MCP server.
 * @param name - Tool name (snake_case).
 * @param config - Title, description, and zod input schema.
 * @param handler - Does the work; returns `{ summary, data }`, or a
 *   `toolError()` result for expected problems.
 */
export function registerReadOnlyTool<TSchema extends z.ZodObject>(
  server: McpServer,
  name: string,
  config: { title: string; description: string; inputSchema: TSchema },
  handler: (args: z.output<TSchema>) => Promise<ToolSuccess | CallToolResult>
): void {
  // The SDK validates arguments against inputSchema before calling this, so
  // they have the schema's output type.
  const callback: ToolCallback<StandardSchemaWithJSON> = async (args) => {
    const outcome = await handler(args as z.output<TSchema>);
    // Errors (and any other full results) pass through unchanged
    if ('content' in outcome) {
      return outcome;
    }
    return toolResult(outcome.summary, outcome.data, await toolCacheInfo(name, args));
  };

  server.registerTool(
    name,
    {
      ...config,
      inputSchema: config.inputSchema as StandardSchemaWithJSON,
      annotations: readOnlyAnnotations
    },
    callback
  );
}
