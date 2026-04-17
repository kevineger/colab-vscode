/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { expect } from 'chai';
import { CellHistory } from './cell-history';
import { CellOutput } from './types';

describe('CellHistory', () => {
  let history: CellHistory;

  beforeEach(() => {
    history = new CellHistory();
  });

  it('starts empty', () => {
    expect(history.getCells()).to.deep.equal([]);
    expect(history.size()).to.equal(0);
  });

  it('adds a cell and returns its ID', () => {
    const output: CellOutput = {
      executionCount: 1,
      status: 'ok',
      outputs: [{ output_type: 'stream', name: 'stdout', text: 'hello' }],
    };
    const id = history.addCell('print("hello")', output);
    expect(id).to.be.a('string');
    expect(id.length).to.be.greaterThan(0);
    expect(history.size()).to.equal(1);
  });

  it('returns cells in insertion order', () => {
    const output1: CellOutput = {
      executionCount: 1,
      status: 'ok',
      outputs: [],
    };
    const output2: CellOutput = {
      executionCount: 2,
      status: 'ok',
      outputs: [],
    };
    history.addCell('x = 1', output1);
    history.addCell('x = 2', output2);
    const cells = history.getCells();
    expect(cells).to.have.length(2);
    expect(cells[0].code).to.equal('x = 1');
    expect(cells[1].code).to.equal('x = 2');
  });

  it('returns a copy of cells (not a mutable reference)', () => {
    const output: CellOutput = {
      executionCount: 1,
      status: 'ok',
      outputs: [],
    };
    history.addCell('x = 1', output);
    const cells1 = history.getCells();
    const cells2 = history.getCells();
    expect(cells1).to.not.equal(cells2);
  });

  it('retrieves a cell by ID', () => {
    const output: CellOutput = {
      executionCount: 1,
      status: 'ok',
      outputs: [],
    };
    const id = history.addCell('x = 1', output);
    const cell = history.getCellById(id);
    expect(cell).to.not.be.undefined;
    expect(cell!.code).to.equal('x = 1');
  });

  it('returns undefined for unknown cell ID', () => {
    expect(history.getCellById('nonexistent')).to.be.undefined;
  });

  it('stores the timestamp of each cell', () => {
    const output: CellOutput = {
      executionCount: 1,
      status: 'ok',
      outputs: [],
    };
    const before = Date.now();
    history.addCell('x = 1', output);
    const after = Date.now();
    const cell = history.getCells()[0];
    expect(cell.timestamp).to.be.at.least(before);
    expect(cell.timestamp).to.be.at.most(after);
  });

  it('clears all cells', () => {
    const output: CellOutput = {
      executionCount: 1,
      status: 'ok',
      outputs: [],
    };
    history.addCell('x = 1', output);
    history.addCell('x = 2', output);
    expect(history.size()).to.equal(2);
    history.clear();
    expect(history.size()).to.equal(0);
    expect(history.getCells()).to.deep.equal([]);
  });
});
