/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * A lightweight MCP client that spawns the MCP server as a child process
 * and communicates over stdio using JSON-RPC 2.0. Used for E2E testing
 * against real Colab endpoints.
 *
 * The client handles:
 * - Spawning and lifecycle management of the server process
 * - JSON-RPC request/response correlation by `id`
 * - Line-buffered stdout parsing with non-JSON line filtering
 * - Background stderr draining to prevent pipe blocking
 * - Configurable timeouts for cold-start scenarios
 */

import { ChildProcess, spawn } from 'child_process';
import { Writable } from 'stream';

/** Default timeout in milliseconds for JSON-RPC requests. */
const DEFAULT_TIMEOUT_MS = 120_000;

/**
 * The result of calling an MCP tool via `tools/call`.
 */
export interface CallToolResult {
  /** The text/image content blocks returned by the tool. */
  content: { type: string; text?: string }[];
  /** Whether the tool call resulted in an error. */
  isError?: boolean;
  /** Structured content for UI rendering (e.g. display_cell). */
  structuredContent?: Record<string, unknown>;
}

/**
 * A tool definition returned by `tools/list`.
 */
export interface ToolDefinition {
  /** The tool name (e.g. `colab_display_cell`). */
  name: string;
  /** Human-readable description. */
  description?: string;
  /** JSON Schema for the tool's input parameters. */
  inputSchema?: Record<string, unknown>;
}

/**
 * A pending JSON-RPC request awaiting its response.
 */
interface PendingRequest {
  /** Resolves the promise with the parsed result. */
  resolve: (value: unknown) => void;
  /** Rejects the promise with an error. */
  reject: (reason: Error) => void;
  /** Timer handle for the request timeout. */
  timer: ReturnType<typeof setTimeout>;
}

/**
 * A lightweight MCP client that spawns the server as a child process
 * and communicates over stdio. Used for E2E testing.
 */
export class McpTestClient {
  private readonly process: ChildProcess;
  private readonly stdin: Writable;
  private readonly pending = new Map<number, PendingRequest>();
  private nextId = 1;
  private lineBuf = '';
  private readonly timeoutMs: number;
  /** Captured stderr output for debugging. */
  readonly stderr: string[] = [];

  private constructor(proc: ChildProcess, timeoutMs: number) {
    this.process = proc;
    this.timeoutMs = timeoutMs;

    const { stdout, stderr: stderrStream, stdin } = proc;
    if (!stdout || !stderrStream || !stdin) {
      throw new Error('Expected stdio pipes on child process');
    }
    this.stdin = stdin;

    // Line-buffered stdout parsing.
    stdout.on('data', (chunk: Buffer) => {
      this.lineBuf += chunk.toString('utf-8');
      const lines = this.lineBuf.split('\n');
      // Keep the last (possibly incomplete) line in the buffer.
      this.lineBuf = lines.pop() ?? '';
      for (const line of lines) {
        this.handleLine(line);
      }
    });

    // Drain stderr to prevent pipe blocking.
    stderrStream.on('data', (chunk: Buffer) => {
      this.stderr.push(chunk.toString('utf-8'));
    });

    // Reject all pending requests if the process exits unexpectedly.
    proc.on('exit', (code) => {
      const err = new Error(`MCP server exited with code ${String(code)}`);
      for (const [, req] of this.pending) {
        clearTimeout(req.timer);
        req.reject(err);
      }
      this.pending.clear();
    });
  }

  /**
   * Spawns the MCP server and performs the JSON-RPC `initialize` handshake.
   *
   * @param serverPath - Path to the compiled MCP server entry point
   * (e.g. `out/mcp-server.js`).
   * @param timeoutMs - Timeout for each JSON-RPC request in milliseconds.
   * @returns A ready-to-use MCP test client.
   */
  static async create(
    serverPath: string,
    timeoutMs = DEFAULT_TIMEOUT_MS,
  ): Promise<McpTestClient> {
    const proc = spawn('node', [serverPath], {
      stdio: ['pipe', 'pipe', 'pipe'],
      env: { ...process.env },
    });

    const client = new McpTestClient(proc, timeoutMs);

    // Perform the MCP initialize handshake.
    await client.send('initialize', {
      protocolVersion: '2025-03-26',
      capabilities: {},
      clientInfo: { name: 'mcp-e2e-test', version: '0.0.1' },
    });

    // Send initialized notification (no id, no response expected).
    client.notify('notifications/initialized');

    return client;
  }

  /**
   * Calls an MCP tool by name and returns the result.
   *
   * @param name - The tool name (e.g. `colab_display_cell`).
   * @param args - The tool arguments.
   * @returns The tool call result.
   */
  async callTool(
    name: string,
    args: Record<string, unknown> = {},
  ): Promise<CallToolResult> {
    const response = await this.send('tools/call', { name, arguments: args });
    return response as CallToolResult;
  }

  /**
   * Lists all tools registered on the server.
   *
   * @returns An array of tool definitions.
   */
  async listTools(): Promise<ToolDefinition[]> {
    const response = await this.send('tools/list', {});
    const result = response as { tools: ToolDefinition[] };
    return result.tools;
  }

  /**
   * Sends a JSON-RPC request and waits for the correlated response.
   *
   * @param method - The JSON-RPC method name.
   * @param params - The method parameters.
   * @returns The `result` field from the JSON-RPC response.
   * @throws If the server returns a JSON-RPC error or the request times out.
   */
  async send(method: string, params?: unknown): Promise<unknown> {
    const id = this.nextId++;
    const message = JSON.stringify({
      jsonrpc: '2.0',
      id,
      method,
      params: params ?? {},
    });

    return new Promise<unknown>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(
          new Error(
            `MCP request timed out after ${String(this.timeoutMs)}ms: ${method}`,
          ),
        );
      }, this.timeoutMs);

      this.pending.set(id, { resolve, reject, timer });
      this.stdin.write(message + '\n');
    });
  }

  /**
   * Sends a JSON-RPC notification (no `id`, no response expected).
   *
   * @param method - The notification method name.
   * @param params - Optional notification parameters.
   */
  notify(method: string, params?: unknown): void {
    const message = JSON.stringify({
      jsonrpc: '2.0',
      method,
      params: params ?? {},
    });
    this.stdin.write(message + '\n');
  }

  /**
   * Kills the server process and cleans up resources.
   */
  close(): void {
    this.process.kill('SIGTERM');
    for (const [, req] of this.pending) {
      clearTimeout(req.timer);
    }
    this.pending.clear();
  }

  /**
   * Handles a single line of stdout output from the server.
   *
   * Parses JSON-RPC responses and matches them to pending requests.
   * Non-JSON lines (e.g. debug output) are silently ignored.
   *
   * @param line - A single line from stdout.
   */
  private handleLine(line: string): void {
    const trimmed = line.trim();
    if (!trimmed) return;

    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(trimmed) as Record<string, unknown>;
    } catch {
      // Non-JSON output (e.g. debug logs) — ignore.
      return;
    }

    // Ignore notifications (messages without an `id`).
    if (!('id' in parsed) || parsed.id === undefined || parsed.id === null) {
      return;
    }

    const id = parsed.id as number;
    const pending = this.pending.get(id);
    if (!pending) return;

    this.pending.delete(id);
    clearTimeout(pending.timer);

    if ('error' in parsed && parsed.error) {
      const err = parsed.error as { message: string; code?: number };
      pending.reject(new Error(`JSON-RPC error: ${err.message}`));
    } else {
      pending.resolve(parsed.result);
    }
  }
}
