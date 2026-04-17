/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { KernelMessage } from '@jupyterlab/services';
import { IMAGE_MIMES } from './mime-types.js';
import { compactOutputs } from './resource-stash.js';
import { SessionState } from './session-state.js';
import { CellOutput, DisplayCellContent, OutputItem } from './types.js';

/** Result shape returned by the `display_cell` tool handler. */
export interface DisplayCellResult {
  [key: string]: unknown;
  /** The LLM-friendly text content blocks. */
  content: { type: 'text'; text: string }[];
  /** The structured payload for the UI iframe. */
  structuredContent: DisplayCellContent;
}

/** Mutable accumulator for IOPub output collection. */
interface IOPubCollectorState {
  /** Whether any error output has been received. */
  hasError: boolean;
  /** The latest kernel execution count. */
  executionCount: number;
}

/**
 * Collects outputs from a single IOPub message into the output list.
 *
 * Handles `stream`, `execute_result`, `display_data`, and `error`
 * message types. Updates `state.hasError` and `state.executionCount`
 * as side effects.
 *
 * @param msg - The IOPub message from the kernel.
 * @param outputs - The output accumulator to append to.
 * @param state - Mutable state tracking errors and execution count.
 */
function collectIOPubOutputs(
  msg: KernelMessage.IIOPubMessage,
  outputs: OutputItem[],
  state: IOPubCollectorState,
): void {
  if (KernelMessage.isStreamMsg(msg)) {
    outputs.push({
      output_type: 'stream',
      name: msg.content.name,
      text: msg.content.text,
    });
  } else if (
    KernelMessage.isExecuteResultMsg(msg) ||
    KernelMessage.isDisplayDataMsg(msg)
  ) {
    const data = msg.content.data as Record<string, unknown>;
    const outputType = KernelMessage.isExecuteResultMsg(msg)
      ? 'execute_result'
      : 'display_data';
    const item: OutputItem = { output_type: outputType, data: { ...data } };
    if (
      KernelMessage.isExecuteResultMsg(msg) &&
      typeof msg.content.execution_count === 'number'
    ) {
      item.execution_count = msg.content.execution_count;
      state.executionCount = msg.content.execution_count;
    }
    outputs.push(item);
  } else if (KernelMessage.isExecuteInputMsg(msg)) {
    // execute_input is sent for every cell execution, regardless of
    // output type. This is the most reliable source of execution_count.
    if (typeof msg.content.execution_count === 'number') {
      state.executionCount = msg.content.execution_count;
    }
  } else if (KernelMessage.isErrorMsg(msg)) {
    state.hasError = true;
    outputs.push({
      output_type: 'error',
      ename: msg.content.ename,
      evalue: msg.content.evalue,
      traceback: [...msg.content.traceback],
    });
  }
}

/**
 * Handles the `display_cell` MCP tool call.
 *
 * Executes Python code on the persistent kernel session, captures all
 * IOPub outputs, records the cell in history (with full pre-compaction
 * data), compacts large binary data for transport, and returns dual
 * content: an LLM-friendly text summary and a structured payload for
 * the UI iframe.
 *
 * @param params - The tool parameters containing the Python code.
 * @param state - The current session state.
 * @returns A result with both `content` (text) and `structuredContent`.
 */
export async function handleDisplayCell(
  params: { code: string },
  state: SessionState,
): Promise<DisplayCellResult> {
  const startTime = Date.now();
  const outputs: OutputItem[] = [];
  const collector: IOPubCollectorState = { hasError: false, executionCount: 0 };

  await state.kernel.execute(params.code, (msg) => {
    collectIOPubOutputs(msg, outputs, collector);
  });

  const durationMs = Date.now() - startTime;
  const cellOutput: CellOutput = {
    executionCount: collector.executionCount,
    status: collector.hasError ? 'error' : 'ok',
    outputs,
    durationMs,
  };

  // Record full (pre-compaction) outputs in history.
  const cellId = state.cells.addCell(params.code, deepCopyOutput(cellOutput));

  // Compact the transport copy — replaces large blobs with resource markers.
  const transportOutputs = deepCopyOutputItems(outputs);
  compactOutputs(transportOutputs, state.resources);
  const transportCellOutput: CellOutput = {
    ...cellOutput,
    outputs: transportOutputs,
  };

  const textSummary = formatTextSummary(outputs, collector.executionCount);

  return {
    content: [{ type: 'text', text: textSummary }],
    structuredContent: {
      cellOutput: transportCellOutput,
      code: params.code,
      cellId,
    },
  };
}

/**
 * Builds an LLM-friendly text summary of cell outputs.
 *
 * Images are replaced with `[Image output]` placeholders to avoid
 * sending base64 data to the LLM. Error tracebacks are included in
 * full for debugging context.
 *
 * @param outputs - The output items from execution.
 * @param executionCount - The kernel execution count.
 * @returns The formatted text summary.
 */
function formatTextSummary(
  outputs: OutputItem[],
  executionCount: number,
): string {
  const parts: string[] = [];
  for (const output of outputs) {
    switch (output.output_type) {
      case 'stream':
        if (output.text) parts.push(output.text);
        break;
      case 'execute_result':
      case 'display_data': {
        if (!output.data) break;
        const hasImage = Object.keys(output.data).some((mime) =>
          IMAGE_MIMES.has(mime),
        );
        if (hasImage) {
          parts.push('[Image output]');
        }
        const text = output.data['text/plain'];
        if (typeof text === 'string' && !hasImage) {
          const prefix =
            output.output_type === 'execute_result'
              ? `Out[${String(executionCount)}]: `
              : '';
          parts.push(`${prefix}${text}`);
        }
        break;
      }
      case 'error':
        parts.push(
          `${output.ename ?? ''}: ${output.evalue ?? ''}\n${(output.traceback ?? []).join('\n')}`,
        );
        break;
    }
  }
  return parts.join('\n') || '(no output)';
}

/**
 * Creates a deep copy of a CellOutput, duplicating output items.
 *
 * @param output - The cell output to copy.
 * @returns A deep copy of the cell output.
 */
function deepCopyOutput(output: CellOutput): CellOutput {
  return { ...output, outputs: deepCopyOutputItems(output.outputs) };
}

/**
 * Creates deep copies of OutputItem arrays, cloning data and traceback.
 *
 * @param items - The output items to copy.
 * @returns Deep copies of the output items.
 */
function deepCopyOutputItems(items: OutputItem[]): OutputItem[] {
  return items.map((item) => ({
    ...item,
    data: item.data ? { ...item.data } : undefined,
    traceback: item.traceback ? [...item.traceback] : undefined,
  }));
}
