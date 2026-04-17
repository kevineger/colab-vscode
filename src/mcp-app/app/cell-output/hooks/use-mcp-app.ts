/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
  applyHostFonts,
  type McpUiToolInputNotification,
  type McpUiToolResultNotification,
} from '@modelcontextprotocol/ext-apps';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { useEffect, useRef, useState, useCallback } from 'preact/hooks';
import type { CellOutput, DisplayCellContent } from '../../../server/types.js';

/** Counter for generating stable cell slot IDs. */
let nextStableId = 0;

/**
 * Generates a new unique stable ID for a cell slot.
 *
 * @returns A unique string identifier for the cell slot.
 */
function newStableId(): string {
  return `slot-${String(nextStableId++)}`;
}

/** A cell displayed in the notebook view. */
export interface ReceivedCell {
  /** Stable identifier for this cell slot (survives re-runs). */
  stableId: string;
  /** The Python source code. */
  code: string;
  /** The cell output (null while still executing). */
  cellOutput: CellOutput | null;
  /** The server-assigned cell ID (null until result arrives). */
  cellId: string | null;
  /** When the cell was last updated (epoch ms). */
  updatedAt: number;
  /** Error message from the last re-run attempt, or null. */
  error: string | null;
}

/** State returned by the {@link useMcpApp} hook. */
export interface McpAppState {
  /** Whether the app is connected to the MCP host. */
  connected: boolean;
  /** All cells (including ones still running). */
  cells: ReceivedCell[];
  /** The stableId of the cell currently running, or null. */
  runningStableId: string | null;
  /** Calls a server tool via the MCP Apps SDK. */
  callServerTool: (
    name: string,
    args: Record<string, unknown>,
  ) => Promise<CallToolResult>;
  /**
   * Re-runs a cell: marks it as running, then updates output
   * in-place when the result arrives.
   *
   * @param stableId - The stable slot ID of the cell to re-run.
   * @param code - The (possibly edited) code to execute.
   */
  rerunCell: (stableId: string, code: string) => void;
}

/**
 * Updates a single cell identified by `stableId` with the given
 * partial fields, leaving all other cells untouched.
 *
 * @param setCells - The state setter for the cells array.
 * @param stableId - The stable ID of the cell to update.
 * @param patch - The partial fields to merge into the cell.
 */
function updateCellByStableId(
  setCells: (fn: (prev: ReceivedCell[]) => ReceivedCell[]) => void,
  stableId: string,
  patch: Partial<ReceivedCell>,
): void {
  setCells((prev) =>
    prev.map((cell) =>
      cell.stableId === stableId
        ? { ...cell, ...patch, updatedAt: Date.now() }
        : cell,
    ),
  );
}

/**
 * Connects an {@link App} to the MCP host and applies the
 * initial host theme, style variables, and fonts.
 *
 * @param app - The App instance to connect.
 * @param onConnected - Callback invoked once the handshake succeeds.
 */
function connectToHost(app: App, onConnected: () => void): void {
  app
    .connect()
    .then(() => {
      onConnected();
      const ctx = app.getHostContext();
      if (ctx?.theme) {
        applyDocumentTheme(ctx.theme);
      }
      if (ctx?.styles?.variables) {
        applyHostStyleVariables(ctx.styles.variables);
      }
      if (ctx?.styles?.css?.fonts) {
        applyHostFonts(ctx.styles.css.fonts);
      }
    })
    .catch((err: unknown) => {
      console.error('Failed to connect to MCP host:', err);
    });
}

/**
 * Handles a `toolinput` notification by creating a placeholder
 * cell and recording the pending stable ID so the subsequent
 * `toolresult` can update it in-place.
 *
 * @param params - The tool-input notification parameters.
 * @param pendingStableIdRef - Ref tracking the pending cell slot.
 * @param setRunningStableId - Setter for the running cell ID.
 * @param setCells - Setter for the cells array.
 */
function handleToolInput(
  params: McpUiToolInputNotification['params'],
  pendingStableIdRef: { current: string | null },
  setRunningStableId: (id: string | null) => void,
  setCells: (fn: (prev: ReceivedCell[]) => ReceivedCell[]) => void,
): void {
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
  const code = params?.arguments?.code;
  if (typeof code !== 'string') return;

  const stableId = newStableId();
  pendingStableIdRef.current = stableId;
  setRunningStableId(stableId);

  setCells((prev) => [
    ...prev,
    {
      stableId,
      code,
      cellOutput: null,
      cellId: null,
      updatedAt: Date.now(),
      error: null,
    },
  ]);
}

/**
 * Handles a `toolresult` notification by either updating the
 * pending placeholder cell or appending a new cell.
 *
 * @param params - The tool-result notification parameters.
 * @param pendingStableIdRef - Ref tracking the pending cell slot.
 * @param setRunningStableId - Setter for the running cell ID.
 * @param setCells - Setter for the cells array.
 */
function handleToolResult(
  params: McpUiToolResultNotification['params'],
  pendingStableIdRef: { current: string | null },
  setRunningStableId: (id: string | null) => void,
  setCells: (fn: (prev: ReceivedCell[]) => ReceivedCell[]) => void,
): void {
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
  const structured = params?.structuredContent as
    | DisplayCellContent
    | undefined;
  if (!structured?.cellOutput) return;

  const pendingId = pendingStableIdRef.current;
  pendingStableIdRef.current = null;
  setRunningStableId(null);

  if (pendingId) {
    updateCellByStableId(setCells, pendingId, {
      cellOutput: structured.cellOutput,
      cellId: structured.cellId,
    });
  } else {
    setCells((prev) => [
      ...prev,
      {
        stableId: newStableId(),
        code: structured.code,
        cellOutput: structured.cellOutput,
        cellId: structured.cellId,
        updatedAt: Date.now(),
        error: null,
      },
    ]);
  }
}

/**
 * Connects to the MCP host and manages cell state.
 *
 * @returns The current MCP app state.
 */
export function useMcpApp(): McpAppState {
  const appRef = useRef<App | null>(null);
  const [connected, setConnected] = useState(false);
  const [cells, setCells] = useState<ReceivedCell[]>([]);
  const [runningStableId, setRunningStableId] = useState<string | null>(null);

  /**
   * Tracks the stableId of a cell that was created from a
   * `toolinput` event and is awaiting its `toolresult`.
   * This lets us update the placeholder cell in-place rather
   * than appending a new one.
   */
  const pendingStableIdRef = useRef<string | null>(null);

  useEffect(() => {
    const app = new App({
      name: 'Colab Cell Output',
      version: '0.1.0',
    });
    appRef.current = app;

    app.addEventListener(
      'toolinput',
      (params: McpUiToolInputNotification['params']) => {
        handleToolInput(
          params,
          pendingStableIdRef,
          setRunningStableId,
          setCells,
        );
      },
    );

    app.addEventListener(
      'toolresult',
      (params: McpUiToolResultNotification['params']) => {
        handleToolResult(
          params,
          pendingStableIdRef,
          setRunningStableId,
          setCells,
        );
      },
    );

    connectToHost(app, () => {
      setConnected(true);
    });

    return () => {
      appRef.current = null;
      // Close the underlying transport so the host knows we're
      // gone. The App inherits `close()` from the MCP SDK
      // Protocol class; it is safe to call even if the
      // connection was never fully established.
      app.close().catch((err: unknown) => {
        console.error('Error closing MCP app:', err);
      });
    };
  }, []);

  const callServerTool = useCallback(
    async (
      name: string,
      args: Record<string, unknown>,
    ): Promise<CallToolResult> => {
      if (!appRef.current) throw new Error('App not connected');
      return appRef.current.callServerTool({
        name,
        arguments: args,
      });
    },
    [],
  );

  const rerunCell = useCallback(
    (stableId: string, code: string) => {
      // Clear any previous error for this cell.
      updateCellByStableId(setCells, stableId, {
        error: null,
      });
      setRunningStableId(stableId);

      callServerTool('colab_display_cell', { code })
        .then((result) => {
          const structured = result.structuredContent as
            | DisplayCellContent
            | undefined;
          if (structured?.cellOutput) {
            // Only update output + cellId, keep code stable
            // (the user may have edited it).
            updateCellByStableId(setCells, stableId, {
              cellOutput: structured.cellOutput,
              cellId: structured.cellId,
            });
          }
        })
        .catch((err: unknown) => {
          const message = err instanceof Error ? err.message : String(err);
          console.error('Re-run failed:', err);
          updateCellByStableId(setCells, stableId, {
            error: message,
          });
        })
        .finally(() => {
          setRunningStableId(null);
        });
    },
    [callServerTool],
  );

  return {
    connected,
    cells,
    runningStableId,
    callServerTool,
    rerunCell,
  };
}
