/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { expect } from 'chai';
import * as sinon from 'sinon';
import { Variant, Shape } from '../colab/api';
import { ColabClient } from '../colab/client';
import { ConnectionResolver } from './connection';

describe('ConnectionResolver', () => {
  let colabClientStub: sinon.SinonStubbedInstance<ColabClient>;
  let resolver: ConnectionResolver;

  beforeEach(() => {
    colabClientStub = sinon.createStubInstance(ColabClient);
    resolver = new ConnectionResolver(colabClientStub);
  });

  afterEach(() => {
    sinon.restore();
  });

  it('resolves the latest active assignment', async () => {
    colabClientStub.listAssignments.resolves([
      {
        endpoint: 'abc123',
        accelerator: 'T4',
        variant: Variant.GPU,
        machineShape: Shape.STANDARD,
      },
    ]);
    colabClientStub.refreshConnection.resolves({
      token: 'proxy-token',
      url: 'https://abc123-proxy.googleusercontent.com',
      tokenExpiresInSeconds: 3600,
    });

    const result = await resolver.resolve();

    expect(result.endpoint).to.equal('abc123');
    expect(result.settings.baseUrl).to.equal(
      'https://abc123-proxy.googleusercontent.com/',
    );
    expect(result.settings.token).to.equal('proxy-token');
    expect(colabClientStub.refreshConnection.calledWith('abc123')).to.be.true;
  });

  it('throws when no assignments exist', async () => {
    colabClientStub.listAssignments.resolves([]);

    try {
      await resolver.resolve();
      expect.fail('Should have thrown');
    } catch (e) {
      expect((e as Error).message).to.contain('No active Colab runtime');
    }
  });
});
