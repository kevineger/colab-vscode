/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { expect } from 'chai';
import * as sinon from 'sinon';
import { ConnectionResolver } from '../../mcp/connection';
import { registerMcpApp } from './register';

describe('registerMcpApp', () => {
  let serverStub: {
    registerTool: sinon.SinonStub;
    registerResource: sinon.SinonStub;
  };
  let resolverStub: sinon.SinonStubbedInstance<ConnectionResolver>;

  beforeEach(() => {
    serverStub = {
      registerTool: sinon.stub(),
      registerResource: sinon.stub(),
    };
    resolverStub = sinon.createStubInstance(ConnectionResolver);
  });

  afterEach(() => {
    sinon.restore();
  });

  it('registers the display_cell tool', () => {
    registerMcpApp(serverStub, resolverStub);
    const toolCalls = serverStub.registerTool.getCalls();
    const displayCell = toolCalls.find(
      (c) => c.args[0] === 'colab_display_cell',
    );
    expect(displayCell).to.not.be.undefined;
  });

  it('registers display_cell with ui resourceUri metadata', () => {
    registerMcpApp(serverStub, resolverStub);
    const toolCalls = serverStub.registerTool.getCalls();
    const displayCell = toolCalls.find(
      (c) => c.args[0] === 'colab_display_cell',
    );
    const config = displayCell!.args[1] as {
      _meta?: { ui?: { resourceUri?: string } };
    };
    expect(config._meta?.ui?.resourceUri).to.equal('ui://colab/cell-output');
  });

  it('registers get_cell_history with app-only visibility', () => {
    registerMcpApp(serverStub, resolverStub);
    const toolCalls = serverStub.registerTool.getCalls();
    const getHistory = toolCalls.find(
      (c) => c.args[0] === 'colab_get_cell_history',
    );
    expect(getHistory).to.not.be.undefined;
    const config = getHistory!.args[1] as {
      _meta?: { ui?: { visibility?: string[] } };
    };
    expect(config._meta?.ui?.visibility).to.deep.equal(['app']);
  });

  it('registers fetch_cell_resource with app-only visibility', () => {
    registerMcpApp(serverStub, resolverStub);
    const toolCalls = serverStub.registerTool.getCalls();
    const fetchResource = toolCalls.find(
      (c) => c.args[0] === 'colab_fetch_cell_resource',
    );
    expect(fetchResource).to.not.be.undefined;
    const config = fetchResource!.args[1] as {
      _meta?: { ui?: { visibility?: string[] } };
    };
    expect(config._meta?.ui?.visibility).to.deep.equal(['app']);
  });

  it('registers the cell-output UI resource', () => {
    registerMcpApp(serverStub, resolverStub);
    const resourceCalls = serverStub.registerResource.getCalls();
    const cellOutput = resourceCalls.find(
      (c) => c.args[1] === 'ui://colab/cell-output',
    );
    expect(cellOutput).to.not.be.undefined;
  });

  it('registers exactly 3 tools and 1 resource', () => {
    registerMcpApp(serverStub, resolverStub);
    expect(serverStub.registerTool.callCount).to.equal(3);
    expect(serverStub.registerResource.callCount).to.equal(1);
  });
});
