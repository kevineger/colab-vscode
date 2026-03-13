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
import { Variant, Shape } from '../api';
import { AssignServerTool } from './assign-runtime';

describe('AssignRuntimeTool', () => {
  let vsCodeStub: ReturnType<typeof newVsCodeStub>;
  let assignmentManagerStub: sinon.SinonStubbedInstance<AssignmentManager>;
  let tool: AssignServerTool;

  beforeEach(() => {
    vsCodeStub = newVsCodeStub();
    assignmentManagerStub = sinon.createStubInstance(AssignmentManager);
    tool = new AssignServerTool(vsCodeStub.asVsCode(), assignmentManagerStub);
  });

  afterEach(() => {
    sinon.restore();
  });

  it('requires consent and returns correct message', async () => {
    const params = { accelerator: 'A100' };
    const response = await tool.prepareInvocation(
      { input: params },
      new vsCodeStub.CancellationTokenSource().token,
    );

    if (!response?.confirmationMessages) {
      throw new Error('Response should include confirmation messages');
    }
    expect(response.confirmationMessages.title).to.equal(
      'Colab: Assign Runtime',
    );
    const message = response.confirmationMessages.message;
    if (typeof message === 'string') {
      expect(message).to.contain('A100');
    } else {
      expect(message.value).to.contain('A100');
    }
  });

  it('invokes assignmentManager.assignServer with correct params', async () => {
    assignmentManagerStub.getAvailableServerDescriptors.resolves([
      {
        label: 'Colab GPU T4',
        variant: Variant.GPU,
        accelerator: 'T4',
        shape: Shape.STANDARD,
      },
    ]);
    assignmentManagerStub.getDefaultLabel.resolves('Mock Label');
    const mockServer: ColabAssignedServer = {
      id: '00000000-0000-0000-0000-000000000000',
      label: 'Mock Label',
      variant: Variant.GPU,
      accelerator: 'T4',
      endpoint: 'https://test.com',
      connectionInformation: {
        baseUrl: vsCodeStub.Uri.parse('https://test.com'),
        token: 'mock-token',
        tokenExpiry: new Date(),
        // We use eslint-disable here because mocking complex external types
        // like fetch and WebSocket often requires casts that are otherwise
        // prohibited.
        /* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-assignment */
        fetch: sinon.stub() as any,
        WebSocket: sinon.stub() as any,
        /* eslint-enable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-assignment */
      },
      dateAssigned: new Date(),
    };
    assignmentManagerStub.assignServer.resolves(mockServer);

    const params = { accelerator: 'T4', variant: 'gpu' };
    const result = await tool.invoke(
      {
        input: params,
        toolInvocationToken: undefined,
      },
      new vsCodeStub.CancellationTokenSource().token,
    );

    expect(assignmentManagerStub.assignServer.calledOnce).to.be.true;
    const callArgs = assignmentManagerStub.assignServer.getCall(0).args[0];
    expect(callArgs.accelerator).to.equal('T4');
    expect(callArgs.variant).to.equal(Variant.GPU);

    const part = result.content[0] as vscode.LanguageModelTextPart;
    expect(part.value).to.contain('https://test.com');
  });

  it('returns error message when no matching descriptor is found', async () => {
    assignmentManagerStub.getAvailableServerDescriptors.resolves([
      {
        label: 'Colab CPU',
        variant: Variant.DEFAULT,
      },
    ]);

    const params = { variant: 'gpu' };
    const result = await tool.invoke(
      {
        input: params,
        toolInvocationToken: undefined,
      },
      new vsCodeStub.CancellationTokenSource().token,
    );

    expect(assignmentManagerStub.assignServer.called).to.be.false;
    const part = result.content[0] as vscode.LanguageModelTextPart;
    expect(part.value).to.contain(
      'The requested runtime configuration is not available',
    );
    expect(part.value).to.contain('- CPU');
  });

  it('matches CPU with standard shape when descriptor shape is undefined', async () => {
    assignmentManagerStub.getAvailableServerDescriptors.resolves([
      {
        label: 'Colab CPU',
        variant: Variant.DEFAULT,
        // shape is undefined for non-pro users
      },
    ]);
    assignmentManagerStub.getDefaultLabel.resolves('Colab CPU');
    const mockServer: ColabAssignedServer = {
      id: '00000000-0000-0000-0000-000000000000',
      label: 'Colab CPU',
      variant: Variant.DEFAULT,
      endpoint: 'https://test.com',
      connectionInformation: {
        baseUrl: vsCodeStub.Uri.parse('https://test.com'),
        token: 'mock-token',
        tokenExpiry: new Date(),
        /* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-assignment */
        fetch: sinon.stub() as any,
        WebSocket: sinon.stub() as any,
        /* eslint-enable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-assignment */
      },
      dateAssigned: new Date(),
    };
    assignmentManagerStub.assignServer.resolves(mockServer);

    const params = { variant: 'default', shape: 'standard' };
    const result = await tool.invoke(
      {
        input: params,
        toolInvocationToken: undefined,
      },
      new vsCodeStub.CancellationTokenSource().token,
    );

    expect(assignmentManagerStub.assignServer.calledOnce).to.be.true;
    const part = result.content[
      partIndex(result)
    ] as vscode.LanguageModelTextPart;
    expect(part.value).to.contain('Successfully assigned Colab runtime');
  });
});

function partIndex(result: vscode.LanguageModelToolResult): number {
  return result.content.length - 1;
}
