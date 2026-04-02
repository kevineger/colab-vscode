import './vscode-mock.js';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import { GoogleAuth } from 'google-auth-library';
import * as clientMod from '../../src/colab/client.js';
const { ColabClient } = clientMod;
import * as fileOpsMod from '../../src/colab/operations/file-operations.js';
const { readFileOperation, writeFileOperation } = fileOpsMod;
import * as ttyOpsMod from '../../src/colab/operations/tty-operations.js';
const { ttyOperation } = ttyOpsMod;
import * as jupyterMod from '../../src/jupyter/client/index.js';
const { ProxiedJupyterClient } = jupyterMod;
import { randomUUID } from 'crypto';
import * as apiMod from '../../src/colab/api.js';
const { Variant, Shape } = apiMod;

const server = new Server(
  { name: '@googlecolab/mcp', version: '0.1.0' },
  { capabilities: { tools: {} } },
);

const auth = new GoogleAuth({
  scopes: ['https://www.googleapis.com/auth/cloud-platform'],
});

let colabInstancePromise: Promise<{ assignment: apiMod.Assignment }> | null =
  null;

async function getColabInstance() {
  if (colabInstancePromise) return colabInstancePromise;

  colabInstancePromise = (async () => {
    const client = await auth.getClient();
    const token = await client.getAccessToken();
    const colab = ColabClient.create(
      new URL('https://colab.research.google.com'),
      new URL('https://colab.research.google.com'),
      { appName: '@googlecolab/mcp', extensionVersion: '0.1.0' },
      async () => token.token!,
      undefined,
    );

    const uuid = randomUUID();
    const { assignment } = await colab.assign(uuid, {
      shape: Shape.STANDARD,
      variant: Variant.DEFAULT,
    }); // DEFAULT cpu
    return { assignment };
  })();

  return colabInstancePromise;
}

server.setRequestHandler(ListToolsRequestSchema, async () => {
  return {
    tools: [
      {
        name: 'colab_read_file',
        description: 'Read a file from Colab',
        inputSchema: {
          type: 'object',
          properties: { path: { type: 'string' } },
          required: ['path'],
        },
      },
      {
        name: 'colab_write_file',
        description: 'Write a file to Colab',
        inputSchema: {
          type: 'object',
          properties: {
            path: { type: 'string' },
            content: { type: 'string' },
          },
          required: ['path', 'content'],
        },
      },
      {
        name: 'colab_tty',
        description: 'Execute a terminal command on Colab',
        inputSchema: {
          type: 'object',
          properties: { command: { type: 'string' } },
          required: ['command'],
        },
      },
    ],
  };
});

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  if (
    request.params.name === 'colab_read_file' ||
    request.params.name === 'colab_write_file' ||
    request.params.name === 'colab_tty'
  ) {
    const { assignment } = await getColabInstance();

    if (request.params.name === 'colab_tty') {
      const proxyInfo = assignment.runtimeProxyInfo;
      if (!proxyInfo) {
        throw new Error('No proxy info');
      }
      const connectionInfo = {
        baseUrl: proxyInfo.url,
        token: proxyInfo.token,
      };

      const output = await ttyOperation(
        connectionInfo,
        String(request.params.arguments?.command),
      );
      return { content: [{ type: 'text', text: output }] };
    }

    // Mock JupyterConnectionManager interface expected by readFileOperation / writeFileOperation
    const jupyterMock = {
      getOrCreate: async (_endpoint: string) => {
        const proxyInfo = assignment.runtimeProxyInfo;
        if (!proxyInfo) {
          throw new Error('No proxy info');
        }

        const jupyterClient = ProxiedJupyterClient.withStaticConnection({
          connectionInformation: {
            baseUrl: {
              fsPath: proxyInfo.url,
              toString: () => proxyInfo.url,
              scheme: 'https',
              authority: '',
              path: proxyInfo.url,
              query: '',
              fragment: '',
              // @ts-expect-error - mock Uri doesn't need full implementation
              with: () => ({}),
              toJSON: () => proxyInfo.url,
            },
            token: proxyInfo.token,
          },
        });
        return jupyterClient.contents;
      },
    };

    if (request.params.name === 'colab_read_file') {
      const content = await readFileOperation(
        jupyterMock as any,
        assignment.endpoint,
        String(request.params.arguments?.path),
      );
      return { content: [{ type: 'text', text: content }] };
    }

    if (request.params.name === 'colab_write_file') {
      await writeFileOperation(
        jupyterMock as any,
        assignment.endpoint,
        String(request.params.arguments?.path),
        String(request.params.arguments?.content),
      );
      return { content: [{ type: 'text', text: 'File written successfully' }] };
    }
  }
  throw new Error('Tool not found');
});

const transport = new StdioServerTransport();
server.connect(transport).catch(console.error);
