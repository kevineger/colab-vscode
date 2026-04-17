/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Entry point for the standalone Colab MCP server.
 * This file is bundled into `out/mcp-server.js` and runs as a stdio
 * process.
 *
 * Creates a {@link ADCTokenProvider} for authentication, a
 * {@link ColabClient} for API access, and a {@link ConnectionResolver}
 * for Jupyter connections, then registers all 8 Colab tools on an MCP
 * server and starts the stdio transport.
 */

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { ColabClient } from '../colab/client';
import { registerMcpApp } from '../mcp-app/server/register.js';
import { ADCTokenProvider } from './auth';
import { ConnectionResolver } from './connection';
import { handleAssignServer } from './tools/assign-server';
import { handleExecuteHeadless } from './tools/execute-headless';
import { handleListDirectory } from './tools/list-directory';
import { handleReadFile } from './tools/read-file';
import { handleServerStatus } from './tools/server-status';
import { handleTerminalExecution } from './tools/terminal-execution';
import { handleUnassignServer } from './tools/unassign-server';
import { handleWriteFile } from './tools/write-file';

const DEFAULT_COLAB_DOMAIN = 'https://colab.research.google.com';
const DEFAULT_COLAB_GAPI_DOMAIN = 'https://colab.pa.googleapis.com';

/**
 * Starts the Colab MCP server.
 *
 * Reads configuration from environment variables, creates the
 * necessary service dependencies, registers all tool handlers, and
 * connects the stdio transport.
 */
async function main(): Promise<void> {
  const env = process.env;

  const tokenProvider = new ADCTokenProvider(env.COLAB_ACCESS_TOKEN);

  const colabDomain = new URL(env.COLAB_DOMAIN ?? DEFAULT_COLAB_DOMAIN);
  const colabGapiDomain = new URL(
    env.COLAB_GAPI_DOMAIN ?? DEFAULT_COLAB_GAPI_DOMAIN,
  );

  const callerInfo = {
    appName: 'colab-mcp-server',
    extensionVersion: '0.7.5',
  };

  const getAccessToken = () => tokenProvider.getAccessToken();

  const colabClient = ColabClient.create(
    colabDomain,
    colabGapiDomain,
    callerInfo,
    getAccessToken,
    undefined,
  );

  const connectionResolver = new ConnectionResolver(colabClient);

  const server = new McpServer({
    name: 'Google Colab',
    version: '0.7.5',
  });

  // Read-only tools
  server.registerTool(
    'colab_server_status',
    {
      description:
        'Retrieves the current hardware status, ' +
        'RAM/Disk usage, and quota.',
      annotations: { readOnlyHint: true, title: 'Colab Server Status' },
    },
    async () => handleServerStatus(colabClient),
  );

  server.registerTool(
    'colab_read_file',
    {
      description: 'Reads a file from the assigned Colab VM.',
      inputSchema: {
        path: z.string().describe('The path to the file on the Colab VM.'),
      },
      annotations: {
        readOnlyHint: true,
        title: 'Read File from Colab',
      },
    },
    async ({ path }) => handleReadFile({ path }, connectionResolver),
  );

  server.registerTool(
    'colab_list_directory',
    {
      description:
        'Lists the contents of a directory on the assigned ' + 'Colab VM.',
      inputSchema: {
        path: z.string().describe('The path to the directory.'),
      },
      annotations: {
        readOnlyHint: true,
        title: 'List Directory on Colab',
      },
    },
    async ({ path }) => handleListDirectory({ path }, connectionResolver),
  );

  // Mutating tools
  server.registerTool(
    'colab_assign_server',
    {
      description: 'Provisions a new Colab VM.',
      inputSchema: {
        variant: z
          .enum(['CPU', 'GPU', 'TPU'])
          .optional()
          .describe('The runtime variant.'),
        accelerator: z
          .string()
          .optional()
          .describe('Accelerator type (e.g., T4, V100, A100).'),
        shape: z
          .enum(['standard', 'high-mem'])
          .optional()
          .describe('Machine shape.'),
        version: z.string().optional().describe('Server version label.'),
        alias: z
          .string()
          .optional()
          .describe('A friendly name for the server.'),
      },
      annotations: { title: 'Assign Colab Server' },
    },
    async (params) => handleAssignServer(params, colabClient),
  );

  server.registerTool(
    'colab_unassign_server',
    {
      description: 'Terminates the specified Colab VM.',
      inputSchema: {
        endpoint: z
          .string()
          .describe('The endpoint of the server to unassign.'),
      },
      annotations: {
        destructiveHint: true,
        title: 'Unassign Colab Server',
      },
    },
    async ({ endpoint }) => handleUnassignServer({ endpoint }, colabClient),
  );

  server.registerTool(
    'colab_write_file',
    {
      description: 'Writes a file to the assigned Colab VM.',
      inputSchema: {
        path: z.string().describe('The path where the file should be written.'),
        content: z.string().describe('The content to write to the file.'),
      },
      annotations: {
        destructiveHint: true,
        title: 'Write File to Colab',
      },
    },
    async ({ path, content }) =>
      handleWriteFile({ path, content }, connectionResolver),
  );

  server.registerTool(
    'colab_execute_headless',
    {
      description:
        'Runs Python code in a background kernel on the ' +
        'assigned Colab VM.',
      inputSchema: {
        code: z.string().describe('The Python code to execute.'),
      },
      annotations: { title: 'Execute Code (Headless)' },
    },
    async ({ code }) => handleExecuteHeadless({ code }, connectionResolver),
  );

  server.registerTool(
    'colab_terminal_execution',
    {
      description:
        'Executes a bash command in the terminal on the ' +
        'assigned Colab VM.',
      inputSchema: {
        command: z.string().describe('The bash command to execute.'),
      },
      annotations: { title: 'Execute Terminal Command' },
    },
    async ({ command }) =>
      handleTerminalExecution({ command }, connectionResolver),
  );

  // MCP App tools and resources (display_cell, get_cell_history, etc.)
  registerMcpApp(server, connectionResolver);

  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err: unknown) => {
  process.stderr.write(
    `Fatal: ${err instanceof Error ? err.message : String(err)}\n`,
  );
  process.exit(1);
});
