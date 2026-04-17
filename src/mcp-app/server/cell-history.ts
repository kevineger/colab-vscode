/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { CellOutput, ExecutedCell } from './types.js';

function generateCellId(): string {
  const timestamp = Date.now().toString(36);
  const random = Math.random().toString(36).substring(2, 8);
  return `cell-${timestamp}-${random}`;
}

/**
 * Tracks executed cells in insertion order for session history.
 *
 * Each cell is assigned a unique ID on insertion. The history provides
 * lookup by ID and returns defensive copies from `getCells()`.
 */
export class CellHistory {
  private readonly cells: ExecutedCell[] = [];

  /**
   * Adds a cell and returns its unique ID.
   *
   * @param code - The Python source code that was executed.
   * @param output - The aggregated cell output.
   * @returns The unique cell ID.
   */
  addCell(code: string, output: CellOutput): string {
    const id = generateCellId();
    this.cells.push({ id, code, output, timestamp: Date.now() });
    return id;
  }

  /**
   * Returns a shallow copy of all cells in insertion order.
   *
   * @returns A copy of the cells array.
   */
  getCells(): ExecutedCell[] {
    return [...this.cells];
  }

  /**
   * Returns the cell with the given ID, or undefined.
   *
   * @param id - The cell ID to look up.
   * @returns The matching cell, or undefined.
   */
  getCellById(id: string): ExecutedCell | undefined {
    return this.cells.find((c) => c.id === id);
  }

  /**
   * Returns the number of cells in history.
   *
   * @returns The cell count.
   */
  size(): number {
    return this.cells.length;
  }

  /** Removes all cells from history. */
  clear(): void {
    this.cells.length = 0;
  }
}
