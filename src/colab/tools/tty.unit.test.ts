/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { expect } from 'chai';
import * as sinon from 'sinon';
import { AssignmentManager } from '../../jupyter/assignments';
import { newVsCodeStub } from '../../test/helpers/vscode';
import { TtyTool } from './tty';

describe('TtyTool', () => {
  let vsCodeStub: ReturnType<typeof newVsCodeStub>;
  let assignmentManagerStub: sinon.SinonStubbedInstance<AssignmentManager>;
  let tool: TtyTool;

  beforeEach(() => {
    vsCodeStub = newVsCodeStub();
    assignmentManagerStub = sinon.createStubInstance(AssignmentManager);
    tool = new TtyTool(vsCodeStub.asVsCode(), assignmentManagerStub);
  });

  afterEach(() => {
    sinon.restore();
  });

  it('throws error if no assigned runtime', async () => {
    assignmentManagerStub.latestServer.resolves(undefined);

    try {
      await tool.invoke(
        { input: { command: 'ls' }, toolInvocationToken: undefined },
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
    const params = { command: 'ls -l' };
    const response = await tool.prepareInvocation(
      { input: params },
      new vsCodeStub.CancellationTokenSource().token,
    );

    if (!response?.confirmationMessages) {
      throw new Error('Response should include confirmation messages');
    }
    expect(response.confirmationMessages.title).to.equal(
      'Colab: Terminal Command',
    );
    const message = response.confirmationMessages.message;
    if (typeof message === 'string') {
      expect(message).to.contain('ls -l');
    } else {
      expect(message.value).to.contain('ls -l');
    }
  });
});
