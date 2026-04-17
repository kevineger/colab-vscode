/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useRef, useState } from "preact/hooks";
import type { ReceivedCell } from "../hooks/use-mcp-app";
import { CodeBlock } from "./code-block";
import { OutputArea, type FetchResourceFn } from "./output-area";

interface CellProps {
  /** The cell data to render. */
  cell: ReceivedCell;
  /** Whether this cell is currently executing. */
  running?: boolean;
  /**
   * Called to re-run the cell with the given stable ID and
   * (possibly edited) code.
   */
  onRerun: (stableId: string, code: string) => void;
  /** Callback to lazily fetch stashed binary resources. */
  fetchResource?: FetchResourceFn;
}

/**
 * Renders a single cell with code (collapsed by default),
 * output, and a run/stop button.
 *
 * @param root0 - The component props.
 * @returns The rendered cell component.
 */
export function Cell({
  cell,
  running = false,
  onRerun,
  fetchResource,
}: CellProps) {
  const { code, cellOutput, stableId, error } = cell;

  const [collapsed, setCollapsed] = useState(true);
  const editedCodeRef = useRef(code);

  const handleCodeChange = useCallback((newCode: string) => {
    editedCodeRef.current = newCode;
  }, []);

  const handleRerun = useCallback(() => {
    onRerun(stableId, editedCodeRef.current);
  }, [onRerun, stableId]);

  const toggleCollapsed = useCallback(() => {
    setCollapsed((prev) => !prev);
  }, []);

  const isError = cellOutput?.status === "error";
  const executionCount = cellOutput?.executionCount ?? 0;
  const durationMs = cellOutput?.durationMs;

  return (
    <div className={`cell ${isError ? "cell-error" : ""}`}>
      <div className="cell-header">
        <button
          className={`chevron-toggle ${collapsed ? "" : "chevron-expanded"}`}
          onClick={toggleCollapsed}
          title={collapsed ? "Show code" : "Hide code"}
          aria-label={collapsed ? "Show code" : "Hide code"}
        >
          ▶
        </button>
        <span className="execution-count">[{executionCount}]</span>
        {cellOutput !== null && cellOutput.status === "ok" && (
          <span className="status-badge status-ok">ok</span>
        )}
        {isError && <span className="status-badge status-error">error</span>}
        {durationMs !== undefined && (
          <span className="duration">{(durationMs / 1000).toFixed(1)}s</span>
        )}
        <span className="cell-header-spacer" />
        <button
          className={`rerun-button ${running ? "rerun-running" : ""}`}
          onClick={handleRerun}
          disabled={running}
          title={running ? "Running…" : "Re-run"}
        >
          {running ? "◼" : "▶"}
        </button>
      </div>
      <div className={collapsed ? "code-collapsed" : ""}>
        <CodeBlock
          code={code}
          visible={!collapsed}
          onCodeChange={handleCodeChange}
          onShiftEnter={handleRerun}
        />
      </div>
      {cellOutput !== null && cellOutput.outputs.length > 0 && (
        <OutputArea
          outputs={cellOutput.outputs}
          fetchResource={fetchResource}
        />
      )}
      {error !== null && (
        <div className="cell-rerun-error" role="alert">
          Re-run failed: {error}
        </div>
      )}
      {running && cellOutput === null && (
        <div className="cell-running-placeholder">Executing…</div>
      )}
    </div>
  );
}
