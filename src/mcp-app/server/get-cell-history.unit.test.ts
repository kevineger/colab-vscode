/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { expect } from 'chai';
import { CellHistory } from './cell-history';
import { handleGetCellHistory } from './get-cell-history';

describe('handleGetCellHistory', () => {
  it('returns empty cells array when history is empty', () => {
    const history = new CellHistory();
    const result = handleGetCellHistory(history);
    const parsed = JSON.parse(result.content[0].text) as { cells: unknown[] };
    expect(parsed.cells).to.deep.equal([]);
  });

  it('returns all cells from history', () => {
    const history = new CellHistory();
    history.addCell('x = 1', { executionCount: 1, status: 'ok', outputs: [] });
    history.addCell('x = 2', { executionCount: 2, status: 'ok', outputs: [] });
    const result = handleGetCellHistory(history);
    const parsed = JSON.parse(result.content[0].text) as {
      cells: { code: string }[];
    };
    expect(parsed.cells).to.have.length(2);
    expect(parsed.cells[0].code).to.equal('x = 1');
    expect(parsed.cells[1].code).to.equal('x = 2');
  });
});
