/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { expect } from 'chai';
import * as sinon from 'sinon';
import type vscode from 'vscode';
import { AssignmentManager } from '../../jupyter/assignments';
import { ColabAssignedServer } from '../../jupyter/servers';
import { newVsCodeStub } from '../../test/helpers/vscode';
import { SubscriptionTier, Variant, ConsumptionUserInfo } from '../api';
import { ColabClient } from '../client';
import { StatusTool } from './status';

describe('StatusTool', () => {
  let vsCodeStub: ReturnType<typeof newVsCodeStub>;
  let colabClientStub: sinon.SinonStubbedInstance<ColabClient>;
  let assignmentManagerStub: sinon.SinonStubbedInstance<AssignmentManager>;
  let tool: StatusTool;

  beforeEach(() => {
    vsCodeStub = newVsCodeStub();
    colabClientStub = sinon.createStubInstance(ColabClient);
    assignmentManagerStub = sinon.createStubInstance(AssignmentManager);
    tool = new StatusTool(
      vsCodeStub.asVsCode(),
      colabClientStub,
      assignmentManagerStub,
    );
  });

  afterEach(() => {
    sinon.restore();
  });

  it('returns correctly formatted status result', async () => {
    colabClientStub.getConsumptionUserInfo.resolves({
      subscriptionTier: SubscriptionTier.PRO,
      paidComputeUnitsBalance: 100.5,
      consumptionRateHourly: 10,
      assignmentsCount: 1,
      eligibleAccelerators: [],
      ineligibleAccelerators: [],
    } as ConsumptionUserInfo);

    const mockServer: ColabAssignedServer = {
      /* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-assignment */
      id: '00000000-0000-0000-0000-000000000000' as any,
      /* eslint-enable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-assignment */
      label: 'Test Server',
      endpoint: 'https://test.com',
      accelerator: 'T4',
      variant: Variant.GPU,
      connectionInformation: {
        baseUrl: vsCodeStub.Uri.parse('https://test.com'),
        token: 'mock-token',
        tokenExpiry: new Date(),
        // We use eslint-disable here because mocking complex external types
        // like fetch and WebSocket often requires casts that are otherwise
        // prohibited.
        /* eslint-disable @typescript-eslint/no-explicit-any */
        /* eslint-disable @typescript-eslint/no-unsafe-assignment */
        fetch: sinon.stub() as any,
        WebSocket: sinon.stub() as any,
        /* eslint-enable @typescript-eslint/no-unsafe-assignment */
        /* eslint-enable @typescript-eslint/no-explicit-any */
      },
      dateAssigned: new Date(),
    };

    assignmentManagerStub.getServers.resolves({
      assigned: [mockServer],
      unowned: [],
    });

    const result = await tool.invoke(
      {
        input: {},
        toolInvocationToken: undefined,
      } as vscode.LanguageModelToolInvocationOptions<object>,
      new vsCodeStub.CancellationTokenSource().token,
    );

    const part = result.content[0] as vscode.LanguageModelTextPart;
    const data = JSON.parse(part.value) as {
      subscriptionTier: SubscriptionTier;
      activeAssignments: { label: string }[];
    };

    expect(data.subscriptionTier).to.equal(SubscriptionTier.PRO);
    expect(data.activeAssignments).to.have.length(1);
    expect(data.activeAssignments[0].label).to.equal('Test Server');
  });

  it('handles no active servers', async () => {
    colabClientStub.getConsumptionUserInfo.resolves({
      subscriptionTier: SubscriptionTier.NONE,
      paidComputeUnitsBalance: 0,
      consumptionRateHourly: 0,
    } as ConsumptionUserInfo);

    assignmentManagerStub.getServers.resolves({
      assigned: [],
      unowned: [],
    });

    const result = await tool.invoke(
      {
        input: {},
        toolInvocationToken: undefined,
      } as vscode.LanguageModelToolInvocationOptions<object>,
      new vsCodeStub.CancellationTokenSource().token,
    );

    const part = result.content[0] as vscode.LanguageModelTextPart;
    const data = JSON.parse(part.value) as {
      activeAssignments: unknown[];
    };

    expect(data.activeAssignments).to.be.empty;
  });

  it('does not require consent', async () => {
    const response = await tool.prepareInvocation(
      { input: {} },
      new vsCodeStub.CancellationTokenSource().token,
    );
    expect(response?.confirmationMessages).to.be.undefined;
  });
});
