/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * E2E tests for the MCP server against real Colab endpoints.
 *
 * Prerequisites:
 * - ADC configured: `gcloud auth application-default login`
 * - OR `COLAB_ACCESS_TOKEN` environment variable set
 *
 * Run: `npm run test:e2e:mcp`
 *
 * These tests provision real Colab VMs and execute real code.
 * They are NOT run in CI — manual execution only.
 */

import * as path from 'path';
import { expect } from 'chai';
import { CallToolResult, McpTestClient, ToolDefinition } from './mcp-client';

/** Path to the compiled MCP server entry point. */
const SERVER_PATH = path.resolve(__dirname, '..', '..', '..', 'mcp-server.js');

/**
 * The total number of tools registered by the MCP server.
 * 8 base tools + 3 MCP App tools = 11.
 */
const EXPECTED_TOOL_COUNT = 11;

/**
 * Parses the text content from a tool result into a JSON object.
 *
 * @param result - The tool call result.
 * @returns The parsed JSON object from the first text content block.
 */
function parseTextContent(result: CallToolResult): unknown {
  expect(result.content).to.have.length.greaterThan(0);
  const textBlock = result.content[0];
  expect(textBlock.type).to.equal('text');
  return JSON.parse(textBlock.text!);
}

describe('MCP Server E2E', function () {
  // These tests hit real Colab endpoints and provision VMs.
  this.timeout(120_000);

  let client: McpTestClient;
  let assignedEndpoint: string | undefined;

  before(async function () {
    client = await McpTestClient.create(SERVER_PATH);

    // Assign a CPU server for the test session.
    const result = await client.callTool('colab_assign_server');
    expect(result.content).to.have.length(1);
    expect(result.content[0].text).to.include('Successfully assigned');

    // Extract the endpoint from the response text.
    const match = /runtime: (.+)$/.exec(result.content[0].text ?? '');
    expect(match, 'Expected endpoint in assign response').to.not.be.null;
    assignedEndpoint = match?.[1];
  });

  after(async function () {
    // Increase timeout for teardown — unassign can be slow.
    this.timeout(60_000);

    if (assignedEndpoint) {
      try {
        await client.callTool('colab_unassign_server', {
          endpoint: assignedEndpoint,
        });
      } catch {
        // Best-effort cleanup; don't fail the suite on teardown errors.
      }
    }

    client.close();
  });

  it('lists all 11 tools', async () => {
    const tools = await client.listTools();
    expect(tools).to.have.length(EXPECTED_TOOL_COUNT);

    const toolNames = tools.map((t: ToolDefinition) => t.name);
    expect(toolNames).to.include('colab_server_status');
    expect(toolNames).to.include('colab_assign_server');
    expect(toolNames).to.include('colab_unassign_server');
    expect(toolNames).to.include('colab_read_file');
    expect(toolNames).to.include('colab_write_file');
    expect(toolNames).to.include('colab_list_directory');
    expect(toolNames).to.include('colab_execute_headless');
    expect(toolNames).to.include('colab_terminal_execution');
    expect(toolNames).to.include('colab_display_cell');
    expect(toolNames).to.include('colab_get_cell_history');
    expect(toolNames).to.include('colab_fetch_cell_resource');
  });

  it('returns server status with subscription tier', async () => {
    const result = await client.callTool('colab_server_status');
    const status = parseTextContent(result) as {
      subscriptionTier: string;
      activeAssignments: unknown[];
    };

    expect(status).to.have.property('subscriptionTier');
    expect(status.activeAssignments)
      .to.be.an('array')
      .with.length.greaterThan(0);
  });

  describe('display_cell', () => {
    it('captures print output', async () => {
      const result = await client.callTool('colab_display_cell', {
        code: 'print("hello world")',
      });

      // Text content for LLM.
      expect(result.content[0].text).to.include('hello world');

      // Structured content for UI.
      expect(result.structuredContent).to.exist;
      const sc = result.structuredContent!;
      expect(sc).to.have.property('cellOutput');
      expect(sc).to.have.property('code', 'print("hello world")');
      expect(sc).to.have.property('cellId').that.is.a('string');

      const cellOutput = sc.cellOutput as {
        status: string;
        outputs: { output_type: string; name: string; text: string }[];
      };
      expect(cellOutput.status).to.equal('ok');
      expect(cellOutput.outputs).to.have.length.greaterThan(0);

      const streamOutput = cellOutput.outputs.find(
        (o) => o.output_type === 'stream' && o.name === 'stdout',
      );
      expect(streamOutput, 'Expected stdout stream output').to.exist;
      expect(streamOutput!.text).to.include('hello world');
    });

    it('persists variables across cells', async () => {
      // Define a variable in one cell.
      await client.callTool('colab_display_cell', {
        code: 'test_var = 42',
      });

      // Use it in the next cell.
      const result = await client.callTool('colab_display_cell', {
        code: 'print(test_var)',
      });

      expect(result.content[0].text).to.include('42');
    });

    it('captures matplotlib images and stashes as resources', async () => {
      const result = await client.callTool('colab_display_cell', {
        code: [
          'import matplotlib.pyplot as plt',
          'plt.plot([1, 2, 3], [4, 5, 6])',
          'plt.show()',
        ].join('\n'),
      });

      // LLM text should indicate an image was produced.
      expect(result.content[0].text).to.include('[Image output]');

      // Structured content should have display_data with image/png.
      const sc = result.structuredContent!;
      const cellOutput = sc.cellOutput as {
        outputs: { output_type: string; data?: Record<string, unknown> }[];
      };

      const displayOutput = cellOutput.outputs.find(
        (o) =>
          o.output_type === 'display_data' && o.data && 'image/png' in o.data,
      );
      expect(displayOutput, 'Expected display_data with image/png').to.exist;

      // The image data should be stashed as a resource marker.
      const pngValue = displayOutput!.data!['image/png'] as string;
      expect(pngValue).to.include('__mcp_resource__:');
    });

    it('captures error output with traceback', async () => {
      const result = await client.callTool('colab_display_cell', {
        code: 'raise ValueError("test error")',
      });

      // LLM text should include the error.
      expect(result.content[0].text).to.include('ValueError');
      expect(result.content[0].text).to.include('test error');

      // Structured content should have error status.
      const sc = result.structuredContent!;
      const cellOutput = sc.cellOutput as {
        status: string;
        outputs: {
          output_type: string;
          ename?: string;
          evalue?: string;
          traceback?: string[];
        }[];
      };
      expect(cellOutput.status).to.equal('error');

      const errorOutput = cellOutput.outputs.find(
        (o) => o.output_type === 'error',
      );
      expect(errorOutput, 'Expected error output').to.exist;
      expect(errorOutput!.ename).to.equal('ValueError');
      expect(errorOutput!.evalue).to.equal('test error');
      expect(errorOutput!.traceback)
        .to.be.an('array')
        .with.length.greaterThan(0);
    });

    it('captures stdout and stderr separately', async () => {
      const result = await client.callTool('colab_display_cell', {
        code: [
          'import sys',
          'print("stdout_msg")',
          'print("stderr_msg", file=sys.stderr)',
        ].join('\n'),
      });

      const sc = result.structuredContent!;
      const cellOutput = sc.cellOutput as {
        outputs: { output_type: string; name?: string; text?: string }[];
      };

      const stdoutOutput = cellOutput.outputs.find(
        (o) => o.output_type === 'stream' && o.name === 'stdout',
      );
      expect(stdoutOutput, 'Expected stdout stream').to.exist;
      expect(stdoutOutput!.text).to.include('stdout_msg');

      const stderrOutput = cellOutput.outputs.find(
        (o) => o.output_type === 'stream' && o.name === 'stderr',
      );
      expect(stderrOutput, 'Expected stderr stream').to.exist;
      expect(stderrOutput!.text).to.include('stderr_msg');
    });

    it('captures execute_result for expressions', async () => {
      const result = await client.callTool('colab_display_cell', {
        code: '2 + 2',
      });

      // LLM text should show the result with Out[] prefix.
      expect(result.content[0].text).to.match(/Out\[\d+\]: 4/);

      const sc = result.structuredContent!;
      const cellOutput = sc.cellOutput as {
        outputs: {
          output_type: string;
          data?: Record<string, unknown>;
          execution_count?: number;
        }[];
      };

      const execResult = cellOutput.outputs.find(
        (o) => o.output_type === 'execute_result',
      );
      expect(execResult, 'Expected execute_result output').to.exist;
      expect(execResult!.data).to.have.property('text/plain', '4');
      expect(execResult!.execution_count).to.be.a('number').and.greaterThan(0);
    });

    it('renders DataFrame as HTML', async () => {
      const result = await client.callTool('colab_display_cell', {
        code: [
          'import pandas as pd',
          'pd.DataFrame({"a": [1, 2], "b": [3, 4]})',
        ].join('\n'),
      });

      const sc = result.structuredContent!;
      const cellOutput = sc.cellOutput as {
        outputs: {
          output_type: string;
          data?: Record<string, unknown>;
        }[];
      };

      const execResult = cellOutput.outputs.find(
        (o) => o.output_type === 'execute_result',
      );
      expect(execResult, 'Expected execute_result with DataFrame').to.exist;
      expect(execResult!.data).to.have.property('text/html');

      const html = execResult!.data!['text/html'] as string;
      expect(html).to.include('<table');
    });
  });

  describe('cell history', () => {
    it('returns all previously executed cells', async () => {
      const result = await client.callTool('colab_get_cell_history');
      const history = parseTextContent(result) as {
        cells: { id: string; code: string; output: unknown }[];
      };

      expect(history.cells).to.be.an('array');
      // We've executed several cells above; expect at least those.
      expect(history.cells.length).to.be.greaterThan(0);

      // Each cell should have the expected shape.
      for (const cell of history.cells) {
        expect(cell).to.have.property('id').that.is.a('string');
        expect(cell).to.have.property('code').that.is.a('string');
        expect(cell).to.have.property('output');
      }
    });
  });

  describe('fetch_cell_resource', () => {
    it('retrieves stashed image data', async () => {
      // First, execute a cell that produces an image to get a resource marker.
      const displayResult = await client.callTool('colab_display_cell', {
        code: [
          'import matplotlib.pyplot as plt',
          'plt.figure()',
          'plt.plot([1, 2], [3, 4])',
          'plt.show()',
        ].join('\n'),
      });

      // Extract the resource ID from the stashed marker.
      const sc = displayResult.structuredContent!;
      const cellOutput = sc.cellOutput as {
        outputs: { output_type: string; data?: Record<string, unknown> }[];
      };
      const displayOutput = cellOutput.outputs.find(
        (o) =>
          o.output_type === 'display_data' && o.data && 'image/png' in o.data,
      );
      expect(displayOutput, 'Expected display_data with image/png').to.exist;

      const marker = displayOutput!.data!['image/png'] as string;
      expect(marker).to.include('__mcp_resource__:');
      const resourceId = marker.replace('__mcp_resource__:', '');

      // Fetch the stashed resource.
      const fetchResult = await client.callTool('colab_fetch_cell_resource', {
        resource_id: resourceId,
      });

      expect(fetchResult.isError).to.not.equal(true);
      const resource = parseTextContent(fetchResult) as {
        mime: string;
        data: string;
      };
      expect(resource.mime).to.equal('image/png');
      expect(resource.data).to.be.a('string').with.length.greaterThan(0);
    });

    it('returns error for nonexistent resource ID', async () => {
      const result = await client.callTool('colab_fetch_cell_resource', {
        resource_id: 'nonexistent-id-12345',
      });

      expect(result.isError).to.equal(true);
      expect(result.content[0].text).to.include('not found');
    });
  });
});
