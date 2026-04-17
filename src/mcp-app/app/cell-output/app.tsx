/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback } from "preact/hooks";
import { Cell } from "./components/cell";
import type { FetchResourceFn } from "./components/output-area";
import { useMcpApp } from "./hooks/use-mcp-app";

/**
 * Root component for the Colab Cell Output MCP App.
 *
 * Connects to the MCP host, receives tool results with cell output,
 * and renders each cell with syntax-highlighted code and rich output.
 *
 * @returns The rendered cell output app.
 */
export function CellOutputApp() {
  const { connected, cells, runningStableId, callServerTool, rerunCell } =
    useMcpApp();

  /**
   * Fetches a stashed binary resource by calling the app-only
   * `colab_fetch_cell_resource` tool via the MCP Apps SDK.
   *
   * @param resourceId - The stashed resource identifier.
   * @returns The fetched resource or undefined.
   */
  const fetchResource: FetchResourceFn = useCallback(
    async (resourceId: string) => {
      const result = await callServerTool("colab_fetch_cell_resource", {
        resource_id: resourceId,
      });
      const text = result.content[0];
      if (text.type !== "text") return undefined;
      const parsed = JSON.parse(text.text) as {
        mime: string;
        data: string;
      };
      return parsed;
    },
    [callServerTool],
  );

  if (!connected) {
    return <div className="connecting">Connecting to MCP host…</div>;
  }

  return (
    <div className="cell-output-app">
      {cells.map((cell) => (
        <Cell
          key={cell.stableId}
          cell={cell}
          running={runningStableId === cell.stableId}
          onRerun={rerunCell}
          fetchResource={fetchResource}
        />
      ))}
      {cells.length === 0 && (
        <div className="empty-state">No cells executed yet.</div>
      )}
    </div>
  );
}
