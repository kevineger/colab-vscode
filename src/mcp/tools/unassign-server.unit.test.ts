/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { expect } from 'chai';
import * as sinon from 'sinon';
import { ColabClient } from '../../colab/client';
import { handleUnassignServer } from './unassign-server';

describe('handleUnassignServer', () => {
  let colabClientStub: sinon.SinonStubbedInstance<ColabClient>;

  beforeEach(() => {
    colabClientStub = sinon.createStubInstance(ColabClient);
  });

  afterEach(() => {
    sinon.restore();
  });

  it('calls unassign with the correct endpoint', async () => {
    colabClientStub.unassign.resolves();

    await handleUnassignServer({ endpoint: 'ep-123' }, colabClientStub);

    expect(colabClientStub.unassign.calledOnce).to.be.true;
    expect(colabClientStub.unassign.firstCall.args[0]).to.equal('ep-123');
  });

  it('returns success message with endpoint', async () => {
    colabClientStub.unassign.resolves();

    const result = await handleUnassignServer(
      { endpoint: 'ep-456' },
      colabClientStub,
    );

    expect(result.content).to.have.length(1);
    expect(result.content[0].type).to.equal('text');
    expect(result.content[0].text).to.equal(
      'Successfully unassigned Colab runtime: ep-456',
    );
  });
});
