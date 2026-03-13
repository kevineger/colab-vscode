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
import { ReadFileTool } from './read-file';

describe('ReadFileTool', () => {
  let vsCodeStub: ReturnType<typeof newVsCodeStub>;
  let assignmentManagerStub: sinon.SinonStubbedInstance<AssignmentManager>;
  let jupyterConnectionsStub: sinon.SinonStubbedInstance<JupyterConnectionManager>;
  let tool: ReadFileTool;

  beforeEach(() => {
    vsCodeStub = newVsCodeStub();
    assignmentManagerStub = sinon.createStubInstance(AssignmentManager);
    jupyterConnectionsStub = sinon.createStubInstance(JupyterConnectionManager);
    tool = new ReadFileTool(
      vsCodeStub.asVsCode(),
      assignmentManagerStub,
      jupyterConnectionsStub,
    );
  });

  afterEach(() => {
    sinon.restore();
  });

  it('invokes contentsApi.get with correct path', async () => {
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
      get: sinon.stub().resolves({
        type: 'file',
        content: 'mock file content',
      }),
    };
    /* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-argument */
    jupyterConnectionsStub.getOrCreate.resolves(contentsApiStub as any);
    /* eslint-enable @typescript-eslint/no-explicit-any */

    const result = await tool.invoke(
      {
        input: { path: 'test.txt' },
        toolInvocationToken: undefined,
      },
      new vsCodeStub.CancellationTokenSource().token,
    );

    expect(
      jupyterConnectionsStub.getOrCreate.calledOnceWith('https://test.com'),
    ).to.be.true;
    expect(contentsApiStub.get.calledOnceWith({ path: 'test.txt', content: 1 }))
      .to.be.true;
    const part = result.content[0] as vscode.LanguageModelTextPart;
    expect(part.value).to.equal('mock file content');
  });

  it('throws error if path is not a file', async () => {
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
      get: sinon.stub().resolves({
        type: 'directory',
        content: [],
      }),
    };
    /* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-argument */
    jupyterConnectionsStub.getOrCreate.resolves(contentsApiStub as any);
    /* eslint-enable @typescript-eslint/no-explicit-any */

    try {
      await tool.invoke(
        {
          input: { path: 'some-dir' },
          toolInvocationToken: undefined,
        },
        new vsCodeStub.CancellationTokenSource().token,
      );
      expect.fail('Should have thrown an error');
    } catch (e) {
      expect((e as Error).message).to.contain('is not a file');
    }
  });

  it('throws error if no server found', async () => {
    assignmentManagerStub.latestServer.resolves(undefined);

    try {
      await tool.invoke(
        {
          input: { path: 'test.txt' },
          toolInvocationToken: undefined,
        },
        new vsCodeStub.CancellationTokenSource().token,
      );
      expect.fail('Should have thrown an error');
    } catch (e) {
      expect((e as Error).message).to.contain(
        'No assigned Colab runtime found',
      );
    }
  });

  it('does not require consent', async () => {
    const response = await tool.prepareInvocation(
      { input: { path: 'test.txt' } },
      new vsCodeStub.CancellationTokenSource().token,
    );
    expect(response?.confirmationMessages).to.be.undefined;
  });
});
