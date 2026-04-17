/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * A dictionary of MIME type strings to their data values.
 *
 * Image MIME types (e.g. `image/png`) use base64-encoded strings.
 * Text MIME types (e.g. `text/plain`, `text/html`) use plain strings.
 * JSON MIME types (e.g. `application/vnd.plotly.v1+json`) use parsed objects.
 */
export type MimeBundle = Record<string, unknown>;

/**
 * A single output item from a Jupyter kernel execution.
 *
 * Maps to the Jupyter nbformat output types:
 * - `stream`: stdout/stderr text
 * - `display_data` / `execute_result`: rich MIME bundles
 * - `error`: Python exception with traceback
 */
export interface OutputItem {
  /** The Jupyter output type. */
  output_type: 'stream' | 'display_data' | 'execute_result' | 'error';
  /** The MIME bundle (for display_data / execute_result). */
  data?: MimeBundle;
  /** Stream name (for stream outputs). */
  name?: 'stdout' | 'stderr';
  /** Stream text content (for stream outputs). */
  text?: string;
  /** Error class name (for error outputs). */
  ename?: string;
  /** Error message (for error outputs). */
  evalue?: string;
  /** Error traceback lines (for error outputs). */
  traceback?: string[];
  /** Execution count (for execute_result). */
  execution_count?: number;
}

/**
 * The result of executing a cell: aggregated outputs plus metadata.
 */
export interface CellOutput {
  /** The kernel execution count. */
  executionCount: number;
  /** Whether execution completed successfully. */
  status: 'ok' | 'error';
  /** All output items produced during execution. */
  outputs: OutputItem[];
  /** Wall-clock execution duration in milliseconds. */
  durationMs?: number;
}

/**
 * The `structuredContent` shape returned by the `display_cell` tool.
 * This is the contract between server and UI iframe.
 */
export interface DisplayCellContent {
  /** The aggregated cell output. */
  cellOutput: CellOutput;
  /** The Python source code that was executed. */
  code: string;
  /** Unique cell identifier for history tracking. */
  cellId: string;
}

/**
 * A cell stored in the session history.
 */
export interface ExecutedCell {
  /** Unique cell identifier. */
  id: string;
  /** The Python source code. */
  code: string;
  /** Aggregated cell output (full, pre-compaction). */
  output: CellOutput;
  /** When the cell was executed (epoch ms). */
  timestamp: number;
}

/**
 * A stashed binary resource replaced by a marker in structuredContent.
 */
export interface StashedResource {
  /** The MIME type of the stashed data. */
  mime: string;
  /** The data (base64 for images, JSON string for structured data). */
  data: string;
  /** When the resource was stashed (epoch ms). */
  createdAt: number;
}

/**
 * Marker prefix used to replace large data in structuredContent.
 * The UI fetches the actual data lazily via `fetch_cell_resource`.
 *
 * Format: `__mcp_resource__:<resource-id>`
 */
export const RESOURCE_MARKER = '__mcp_resource__:';
