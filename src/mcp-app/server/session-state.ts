/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { ConnectionResolver } from '../../mcp/connection.js';
import { CellHistory } from './cell-history.js';
import { KernelSession } from './kernel-session.js';
import { ResourceStash } from './resource-stash.js';

/**
 * Aggregated session state for the MCP App.
 *
 * Groups all per-connection state behind a single interface.
 * The in-memory implementation is used for the client-side server
 * (Model A). When the Colab backend ships a hosted `/mcp` endpoint
 * (Model B), the state can be backed by server-side storage instead.
 */
export interface SessionState {
  /** Ordered history of executed cells. */
  readonly cells: CellHistory;
  /** Store for large binary outputs replaced by markers. */
  readonly resources: ResourceStash;
  /** Persistent kernel session for code execution. */
  readonly kernel: KernelSession;
}

/**
 * Creates a new in-memory session state.
 *
 * All state is lost when the process exits.
 *
 * @param resolver - The connection resolver for Colab runtimes.
 * @returns A new in-memory session state instance.
 */
export function createSessionState(resolver: ConnectionResolver): SessionState {
  return {
    cells: new CellHistory(),
    resources: new ResourceStash(),
    kernel: new KernelSession(resolver),
  };
}
