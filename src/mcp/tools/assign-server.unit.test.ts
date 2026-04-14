/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { expect } from 'chai';
import * as sinon from 'sinon';
import { Variant, Shape } from '../../colab/api';
import { ColabClient } from '../../colab/client';
import { handleAssignServer } from './assign-server';

describe('handleAssignServer', () => {
  let colabClientStub: sinon.SinonStubbedInstance<ColabClient>;

  beforeEach(() => {
    colabClientStub = sinon.createStubInstance(ColabClient);
  });

  afterEach(() => {
    sinon.restore();
  });

  it('assigns a server and returns success with endpoint', async () => {
    colabClientStub.assign.resolves({
      assignment: {
        endpoint: 'ep-123',
        accelerator: 'T4',
        variant: Variant.GPU,
        machineShape: Shape.STANDARD,
        idleTimeoutSec: undefined,
        subscriptionState: undefined,
        subscriptionTier: undefined,
        runtimeProxyInfo: {
          token: 'tok',
          tokenExpiresInSeconds: 3600,
          url: 'https://proxy.example.com',
        },
      },
      isNew: true,
    });

    const result = await handleAssignServer(
      { variant: 'GPU', accelerator: 'T4' },
      colabClientStub,
    );

    expect(result.content).to.have.length(1);
    expect(result.content[0].type).to.equal('text');
    expect(result.content[0].text).to.include('ep-123');
    expect(result.content[0].text).to.include('GPU');

    expect(colabClientStub.assign.calledOnce).to.be.true;
    const [, params] = colabClientStub.assign.firstCall.args as [
      string,
      { variant: Variant; accelerator?: string; shape?: Shape },
    ];
    expect(params.variant).to.equal(Variant.GPU);
    expect(params.accelerator).to.equal('T4');
  });

  it('defaults to CPU when no variant specified', async () => {
    colabClientStub.assign.resolves({
      assignment: {
        endpoint: 'ep-456',
        accelerator: 'CPU',
        variant: Variant.DEFAULT,
        machineShape: Shape.STANDARD,
        idleTimeoutSec: undefined,
        subscriptionState: undefined,
        subscriptionTier: undefined,
        runtimeProxyInfo: {
          token: 'tok',
          tokenExpiresInSeconds: 3600,
          url: 'https://proxy.example.com',
        },
      },
      isNew: true,
    });

    const result = await handleAssignServer({}, colabClientStub);

    expect(result.content[0].text).to.include('ep-456');
    expect(result.content[0].text).to.include('CPU');

    const [, params] = colabClientStub.assign.firstCall.args as [
      string,
      { variant: Variant; shape?: Shape },
    ];
    expect(params.variant).to.equal(Variant.DEFAULT);
    expect(params.shape).to.equal(Shape.STANDARD);
  });

  it('maps TPU variant string correctly', async () => {
    colabClientStub.assign.resolves({
      assignment: {
        endpoint: 'ep-789',
        accelerator: 'TPU',
        variant: Variant.TPU,
        machineShape: Shape.STANDARD,
        idleTimeoutSec: undefined,
        subscriptionState: undefined,
        subscriptionTier: undefined,
        runtimeProxyInfo: {
          token: 'tok',
          tokenExpiresInSeconds: 3600,
          url: 'https://proxy.example.com',
        },
      },
      isNew: true,
    });

    await handleAssignServer({ variant: 'TPU' }, colabClientStub);

    const [, params] = colabClientStub.assign.firstCall.args as [
      string,
      { variant: Variant },
    ];
    expect(params.variant).to.equal(Variant.TPU);
  });

  it('maps high-mem shape string correctly', async () => {
    colabClientStub.assign.resolves({
      assignment: {
        endpoint: 'ep-hm',
        accelerator: 'T4',
        variant: Variant.GPU,
        machineShape: Shape.HIGHMEM,
        idleTimeoutSec: undefined,
        subscriptionState: undefined,
        subscriptionTier: undefined,
        runtimeProxyInfo: {
          token: 'tok',
          tokenExpiresInSeconds: 3600,
          url: 'https://proxy.example.com',
        },
      },
      isNew: true,
    });

    await handleAssignServer(
      { variant: 'GPU', shape: 'high-mem' },
      colabClientStub,
    );

    const [, params] = colabClientStub.assign.firstCall.args as [
      string,
      { variant: Variant; shape?: Shape },
    ];
    expect(params.shape).to.equal(Shape.HIGHMEM);
  });
});
