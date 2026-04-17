/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import * as fs from 'fs';
import * as path from 'path';
import { z } from 'zod';
import { ConnectionResolver } from '../../mcp/connection.js';
import { handleDisplayCell } from './display-cell.js';
import { handleFetchCellResource } from './fetch-cell-resource.js';
import { handleGetCellHistory } from './get-cell-history.js';
import { createSessionState } from './session-state.js';

/**
 * Subset of `McpServer` used by registration.
 *
 * Keeps the MCP App decoupled from the concrete `McpServer` class so
 * that it can be unit-tested with simple stubs and eventually
 * extracted into a standalone package.
 *
 * The callback types use a broad signature so that the concrete
 * `McpServer` overloads remain assignable without importing the
 * SDK types.
 */
export interface McpServerLike {
  /** Registers a tool on the server. */
  registerTool(
    name: string,
    config: Record<string, unknown>,
    // eslint-disable-next-line @typescript-eslint/no-unsafe-function-type
    cb: Function,
  ): unknown;
  /** Registers a static resource on the server. */
  registerResource(
    name: string,
    uri: string,
    config: Record<string, unknown>,
    // eslint-disable-next-line @typescript-eslint/no-unsafe-function-type
    cb: Function,
  ): unknown;
}

/**
 * Reads a UI HTML file from the MCP App dist directory.
 *
 * Resolves the path relative to the running script — works both when
 * bundled as `out/mcp-server.js` (copied to `out/mcp-app/` by the
 * esbuild copy plugin) and during development (read from
 * `src/mcp-app/dist/`).
 *
 * @param filename - The filename within the dist
 * directory (e.g. `cell-output/index.html`).
 * @returns The file contents as a UTF-8 string.
 */
export function readUiFile(filename: string): string {
  const candidates = [
    // Bundled: __dirname is `out/`, files at `out/mcp-app/<filename>`.
    path.resolve(__dirname, 'mcp-app', filename),
    // Dev: run from project root, dist at `src/mcp-app/dist/<filename>`.
    path.resolve(__dirname, '..', 'src', 'mcp-app', 'dist', filename),
    path.resolve(__dirname, '..', '..', 'src', 'mcp-app', 'dist', filename),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return fs.readFileSync(candidate, 'utf-8');
    }
  }
  throw new Error(`UI file not found: ${filename}`);
}

/**
 * Registers all MCP App tools and UI resources on the given server.
 *
 * This is the integration point between the base MCP server and the
 * MCP App layer. It creates session state and wires up:
 *
 * - `colab_display_cell` — executes Python and returns rich output
 * - `colab_get_cell_history` — returns session cell history (app-only)
 * - `colab_fetch_cell_resource` — fetches stashed resources (app-only)
 * - `ui://colab/cell-output` — the cell output UI resource
 *
 * @param server - The MCP server (or compatible stub) to register on.
 * @param resolver - The connection resolver for Colab runtimes.
 */
export function registerMcpApp(
  server: McpServerLike,
  resolver: ConnectionResolver,
): void {
  const state = createSessionState(resolver);

  // UI resource: cell-output HTML
  const resourceMimeType = 'text/html;profile=mcp-app';
  server.registerResource(
    'cell-output',
    'ui://colab/cell-output',
    {
      description: 'Cell output UI for the Colab MCP App.',
      mimeType: resourceMimeType,
    },
    () => ({
      contents: [
        {
          uri: 'ui://colab/cell-output',
          text: readUiFile('cell-output/index.html'),
          mimeType: resourceMimeType,
          _meta: {
            ui: {
              csp: {
                resourceDomains: [
                  'https://cdn.plot.ly',
                  'https://cdn.jsdelivr.net',
                ],
              },
            },
          },
        },
      ],
    }),
  );

  // Tool: display_cell — execute Python and render output
  server.registerTool(
    'colab_display_cell',
    {
      description:
        'Executes Python code on the Colab runtime and displays ' +
        'rich output (charts, images, tables) in the UI.',
      inputSchema: {
        code: z.string().describe('The Python code to execute.'),
      },
      annotations: { title: 'Display Cell' },
      _meta: {
        ui: { resourceUri: 'ui://colab/cell-output' },
      },
    },
    async ({ code }: { code: string }) => handleDisplayCell({ code }, state),
  );

  // Tool: get_cell_history — app-only, hidden from LLM
  server.registerTool(
    'colab_get_cell_history',
    {
      description: 'Returns all executed cells from the session history.',
      annotations: { title: 'Get Cell History' },
      _meta: {
        ui: { visibility: ['app'] },
      },
    },
    () => handleGetCellHistory(state.cells),
  );

  // Tool: fetch_cell_resource — app-only, hidden from LLM
  server.registerTool(
    'colab_fetch_cell_resource',
    {
      description: 'Fetches a previously stashed binary resource by ID.',
      inputSchema: {
        resource_id: z.string().describe('The resource ID to fetch.'),
      },
      annotations: { title: 'Fetch Cell Resource' },
      _meta: {
        ui: { visibility: ['app'] },
      },
    },
    ({ resource_id }: { resource_id: string }) =>
      handleFetchCellResource({ resource_id }, state.resources),
  );
}
