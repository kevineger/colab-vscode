/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { expect } from 'chai';
import * as sinon from 'sinon';
import type vscode from 'vscode';
import { AssignmentManager } from '../../jupyter/assignments';
import { JupyterConnectionManager } from '../../jupyter/contents/sessions';
import { ColabAssignedServer } from '../../jupyter/servers';
import { newVsCodeStub } from '../../test/helpers/vscode';
import { Variant } from '../api';
import { WriteFileTool } from './write-file';

describe('WriteFileTool', () => {
  let vsCodeStub: ReturnType<typeof newVsCodeStub>;
  let assignmentManagerStub: sinon.SinonStubbedInstance<AssignmentManager>;
  let jupyterConnectionsStub: sinon.SinonStubbedInstance<JupyterConnectionManager>;
  let tool: WriteFileTool;

  beforeEach(() => {
    vsCodeStub = newVsCodeStub();
    assignmentManagerStub = sinon.createStubInstance(AssignmentManager);
    jupyterConnectionsStub = sinon.createStubInstance(JupyterConnectionManager);
    tool = new WriteFileTool(
      vsCodeStub.asVsCode(),
      assignmentManagerStub,
      jupyterConnectionsStub,
    );
  });

  afterEach(() => {
    sinon.restore();
  });

  it('invokes contentsApi.save with correct params', async () => {
    const mockServer: ColabAssignedServer = {
      /* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-assignment */
      id: '00000000-0000-0000-0000-000000000000' as any,
      /* eslint-enable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-assignment */
      label: 'Test Server',
      variant: Variant.DEFAULT,
      endpoint: 'https://test.com',
      connectionInformation: {
        baseUrl: vsCodeStub.Uri.parse('https://test.com'),
        token: 'mock-token',
        tokenExpiry: new Date(),
      },
      dateAssigned: new Date(),
    };
    assignmentManagerStub.latestServer.resolves(mockServer);

    const contentsApiStub = {
      save: sinon.stub().resolves({}),
    };
    /* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-argument */
    jupyterConnectionsStub.getOrCreate.resolves(contentsApiStub as any);
    /* eslint-enable @typescript-eslint/no-explicit-any */

    const result = await tool.invoke(
      {
        input: { path: 'test.txt', content: 'hello' },
        toolInvocationToken: undefined,
      },
      new vsCodeStub.CancellationTokenSource().token,
    );

    expect(
      jupyterConnectionsStub.getOrCreate.calledOnceWith('https://test.com'),
    ).to.be.true;
    expect(
      contentsApiStub.save.calledOnceWith({
        path: 'test.txt',
        model: {
          content: 'hello',
          type: 'file',
          format: 'text',
        },
      }),
    ).to.be.true;
    const part = result.content[0] as vscode.LanguageModelTextPart;
    expect(part.value).to.contain('Successfully wrote file');
  });

  it('requires consent and returns correct message', async () => {
    const params = { path: 'test.txt', content: 'hello' };
    const response = await tool.prepareInvocation(
      { input: params },
      new vsCodeStub.CancellationTokenSource().token,
    );

    if (!response?.confirmationMessages) {
      throw new Error('Response should include confirmation messages');
    }
    expect(response.confirmationMessages.title).to.equal('Colab: Write File');
    const message = response.confirmationMessages.message;
    if (typeof message === 'string') {
      expect(message).to.contain('test.txt');
    } else {
      expect(message.value).to.contain('test.txt');
    }
  });
});
