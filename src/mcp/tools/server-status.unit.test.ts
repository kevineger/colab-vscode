/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { expect } from 'chai';
import * as sinon from 'sinon';
import { SubscriptionTier, Variant, Shape } from '../../colab/api';
import { ColabClient } from '../../colab/client';
import { Deferred } from '../../test/helpers/async';
import { handleServerStatus } from './server-status';

describe('handleServerStatus', () => {
  let colabClientStub: sinon.SinonStubbedInstance<ColabClient>;

  beforeEach(() => {
    colabClientStub = sinon.createStubInstance(ColabClient);
  });

  afterEach(() => {
    sinon.restore();
  });

  it('returns status with subscription info and active assignments', async () => {
    colabClientStub.getConsumptionUserInfo.resolves({
      subscriptionTier: SubscriptionTier.PRO,
      paidComputeUnitsBalance: 100.5,
      consumptionRateHourly: 10,
      assignmentsCount: 1,
      eligibleAccelerators: [],
      ineligibleAccelerators: [],
    });
    colabClientStub.listAssignments.resolves([
      {
        endpoint: 'abc123',
        accelerator: 'T4',
        variant: Variant.GPU,
        machineShape: Shape.STANDARD,
      },
    ]);

    const result = await handleServerStatus(colabClientStub);

    expect(result.content).to.have.length(1);
    expect(result.content[0].type).to.equal('text');

    const data = JSON.parse(result.content[0].text) as {
      subscriptionTier: SubscriptionTier;
      paidComputeUnitsBalance: number;
      consumptionRateHourly: number;
      activeAssignments: {
        endpoint: string;
        accelerator: string;
        variant: Variant;
        machineShape: Shape;
      }[];
    };

    expect(data.subscriptionTier).to.equal(SubscriptionTier.PRO);
    expect(data.paidComputeUnitsBalance).to.equal(100.5);
    expect(data.consumptionRateHourly).to.equal(10);
    expect(data.activeAssignments).to.have.length(1);
    expect(data.activeAssignments[0].endpoint).to.equal('abc123');
    expect(data.activeAssignments[0].accelerator).to.equal('T4');
    expect(data.activeAssignments[0].variant).to.equal(Variant.GPU);
    expect(data.activeAssignments[0].machineShape).to.equal(Shape.STANDARD);
  });

  it('fetches user info and assignments in parallel', async () => {
    // Use Deferred to prove both calls are initiated before either resolves.
    const userInfoDeferred = new Deferred<{
      subscriptionTier: SubscriptionTier;
      paidComputeUnitsBalance: number;
      consumptionRateHourly: number;
      assignmentsCount: number;
      eligibleAccelerators: never[];
      ineligibleAccelerators: never[];
    }>();
    const assignmentsDeferred = new Deferred<never[]>();

    colabClientStub.getConsumptionUserInfo.returns(userInfoDeferred.promise);
    colabClientStub.listAssignments.returns(assignmentsDeferred.promise);

    const resultPromise = handleServerStatus(colabClientStub);

    // Both methods should have been called before either resolves.
    expect(colabClientStub.getConsumptionUserInfo.calledOnce).to.be.true;
    expect(colabClientStub.listAssignments.calledOnce).to.be.true;

    // Now resolve them.
    userInfoDeferred.resolve({
      subscriptionTier: SubscriptionTier.NONE,
      paidComputeUnitsBalance: 0,
      consumptionRateHourly: 0,
      assignmentsCount: 0,
      eligibleAccelerators: [],
      ineligibleAccelerators: [],
    });
    assignmentsDeferred.resolve([]);

    await resultPromise;
  });

  it('handles empty assignments list', async () => {
    colabClientStub.getConsumptionUserInfo.resolves({
      subscriptionTier: SubscriptionTier.NONE,
      paidComputeUnitsBalance: 0,
      consumptionRateHourly: 0,
      assignmentsCount: 0,
      eligibleAccelerators: [],
      ineligibleAccelerators: [],
    });
    colabClientStub.listAssignments.resolves([]);

    const result = await handleServerStatus(colabClientStub);
    const data = JSON.parse(result.content[0].text) as {
      activeAssignments: unknown[];
    };

    expect(data.activeAssignments).to.be.empty;
  });
});
