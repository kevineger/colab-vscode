/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { expect } from 'chai';
import * as sinon from 'sinon';
import { AssignmentManager } from '../../jupyter/assignments';
import { newVsCodeStub } from '../../test/helpers/vscode';
import { ExecuteHeadlessTool } from './execute-headless';

describe('ExecuteHeadlessTool', () => {
  let vsCodeStub: ReturnType<typeof newVsCodeStub>;
  let assignmentManagerStub: sinon.SinonStubbedInstance<AssignmentManager>;
  let tool: ExecuteHeadlessTool;

  beforeEach(() => {
    vsCodeStub = newVsCodeStub();
    assignmentManagerStub = sinon.createStubInstance(AssignmentManager);
    tool = new ExecuteHeadlessTool(
      vsCodeStub.asVsCode(),
      assignmentManagerStub,
    );
  });

  afterEach(() => {
    sinon.restore();
  });

  it('throws error if no assigned runtime', async () => {
    assignmentManagerStub.latestServer.resolves(undefined);

    try {
      await tool.invoke(
        { input: { code: 'print(1)' }, toolInvocationToken: undefined },
        new vsCodeStub.CancellationTokenSource().token,
      );
      expect.fail('Should have thrown an error');
    } catch (e) {
      expect((e as Error).message).to.contain(
        'No assigned Colab runtime found',
      );
    }
  });

  it('requires consent and returns correct message', async () => {
    const params = { code: 'print("hello")' };
    const response = await tool.prepareInvocation(
      { input: params },
      new vsCodeStub.CancellationTokenSource().token,
    );

    if (!response?.confirmationMessages) {
      throw new Error('Response should include confirmation messages');
    }
    expect(response.confirmationMessages.title).to.equal(
      'Colab: Execute Headless',
    );
    const message = response.confirmationMessages.message;
    if (typeof message === 'string') {
      expect(message).to.contain('print("hello")');
    } else {
      expect(message.value).to.contain('print("hello")');
    }
  });
});
