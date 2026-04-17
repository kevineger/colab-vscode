/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { CellHistory } from './cell-history.js';

/** Result shape returned by the `get_cell_history` tool handler. */
export interface GetCellHistoryResult {
  /** The text content blocks. */
  content: { type: 'text'; text: string }[];
}

/**
 * Handles the `get_cell_history` app-only tool call.
 *
 * Returns all executed cells from the session history as a JSON text
 * response. This tool is hidden from the LLM and called by the UI
 * iframe via `app.callServerTool()`.
 *
 * @param history - The cell history to read from.
 * @returns A result with the cells serialized as JSON.
 */
export function handleGetCellHistory(
  history: CellHistory,
): GetCellHistoryResult {
  const cells = history.getCells();
  return {
    content: [{ type: 'text', text: JSON.stringify({ cells }) }],
  };
}
