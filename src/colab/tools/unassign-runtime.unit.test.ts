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
import { Variant } from '../api';
import { UnassignRuntimeTool } from './unassign-runtime';

describe('UnassignRuntimeTool', () => {
  let vsCodeStub: ReturnType<typeof newVsCodeStub>;
  let assignmentManagerStub: sinon.SinonStubbedInstance<AssignmentManager>;
  let tool: UnassignRuntimeTool;

  beforeEach(() => {
    vsCodeStub = newVsCodeStub();
    assignmentManagerStub = sinon.createStubInstance(AssignmentManager);
    tool = new UnassignRuntimeTool(
      vsCodeStub.asVsCode(),
      assignmentManagerStub,
    );
  });

  afterEach(() => {
    sinon.restore();
  });

  it('requires consent and returns correct message', async () => {
    const params = { endpoint: 'https://test.com' };
    const response = await tool.prepareInvocation(
      { input: params },
      new vsCodeStub.CancellationTokenSource().token,
    );

    if (!response?.confirmationMessages) {
      throw new Error('Response should include confirmation messages');
    }
    expect(response.confirmationMessages.title).to.equal(
      'Colab: Unassign Runtime',
    );
    const message = response.confirmationMessages.message;
    if (typeof message === 'string') {
      expect(message).to.contain('https://test.com');
    } else {
      expect(message.value).to.contain('https://test.com');
    }
  });

  it('invokes assignmentManager.unassignServer with correct server', async () => {
    const mockServer: ColabAssignedServer = {
      /* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-assignment */
      id: '00000000-0000-0000-0000-000000000000' as any,
      /* eslint-enable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-assignment */
      label: 'Mock Label',
      variant: Variant.DEFAULT,
      endpoint: 'https://test.com',
      connectionInformation: {
        baseUrl: vsCodeStub.Uri.parse('https://test.com'),
        token: 'mock-token',
        tokenExpiry: new Date(),
      },
      dateAssigned: new Date(),
    };

    assignmentManagerStub.getServers.resolves({
      assigned: [mockServer],
      unowned: [],
    });

    const result = await tool.invoke(
      {
        input: { endpoint: 'https://test.com' },
        toolInvocationToken: undefined,
      },
      new vsCodeStub.CancellationTokenSource().token,
    );

    expect(assignmentManagerStub.unassignServer.calledOnceWith(mockServer)).to
      .be.true;
    const part = result.content[0] as vscode.LanguageModelTextPart;
    expect(part.value).to.contain('https://test.com');
  });

  it('throws error if server is not found', async () => {
    assignmentManagerStub.getServers.resolves({
      assigned: [],
      unowned: [],
    });

    try {
      await tool.invoke(
        {
          input: { endpoint: 'https://not-found.com' },
          toolInvocationToken: undefined,
        },
        new vsCodeStub.CancellationTokenSource().token,
      );
      expect.fail('Should have thrown an error');
    } catch (e) {
      expect((e as Error).message).to.contain('No server found with endpoint');
    }
  });
});
