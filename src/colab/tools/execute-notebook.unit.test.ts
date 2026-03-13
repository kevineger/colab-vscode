/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { Jupyter } from '@vscode/jupyter-extension';
import { expect } from 'chai';
import * as sinon from 'sinon';
import type vscode from 'vscode';
import { newVsCodeStub } from '../../test/helpers/vscode';
import { ExecuteNotebookTool } from './execute-notebook';

describe('ExecuteNotebookTool', () => {
  let vsCodeStub: ReturnType<typeof newVsCodeStub>;
  let jupyterStub: Jupyter;
  let tool: ExecuteNotebookTool;

  beforeEach(() => {
    vsCodeStub = newVsCodeStub();
    jupyterStub = {
      kernels: {
        getKernel: sinon.stub(),
      },
    } as unknown as Jupyter;
    tool = new ExecuteNotebookTool(vsCodeStub.asVsCode(), jupyterStub);
  });

  afterEach(() => {
    sinon.restore();
  });

  it('executes code in the active notebook editor', async () => {
    const vscode = vsCodeStub.asVsCode();
    tool = new ExecuteNotebookTool(vscode, jupyterStub);
    const mockNotebook = { uri: vsCodeStub.Uri.parse('test://notebook') };
    const windowStub = vscode.window as unknown as {
      activeNotebookEditor: unknown;
    };
    windowStub.activeNotebookEditor = { notebook: mockNotebook };

    const kernelStub = {
      executeCode: sinon.stub().returns({
        [Symbol.asyncIterator]: async function* () {
          yield Promise.resolve({
            items: [
              {
                mime: 'text/plain',
                data: new TextEncoder().encode('execution result'),
              },
            ],
          });
        },
      }),
    };
    (jupyterStub.kernels.getKernel as sinon.SinonStub).resolves(kernelStub);

    const result = await tool.invoke(
      {
        input: { code: 'print(1)' },
        toolInvocationToken: undefined,
      },
      new vsCodeStub.CancellationTokenSource().token,
    );

    expect(
      (jupyterStub.kernels.getKernel as sinon.SinonStub).calledOnceWith(
        mockNotebook.uri,
      ),
    ).to.be.true;
    expect(kernelStub.executeCode.calledOnce).to.be.true;
    const part = result.content[0] as vscode.LanguageModelTextPart;
    expect(part.value).to.equal('execution result');
  });

  it('throws error if no active notebook editor', async () => {
    const vscode = vsCodeStub.asVsCode();
    tool = new ExecuteNotebookTool(vscode, jupyterStub);
    const windowStub = vscode.window as unknown as {
      activeNotebookEditor: unknown;
    };
    windowStub.activeNotebookEditor = undefined;

    try {
      await tool.invoke(
        {
          input: { code: 'print(1)' },
          toolInvocationToken: undefined,
        },
        new vsCodeStub.CancellationTokenSource().token,
      );
      expect.fail('Should have thrown an error');
    } catch (e) {
      expect((e as Error).message).to.contain(
        'No active notebook editor found',
      );
    }
  });

  it('requires consent', async () => {
    const response = await tool.prepareInvocation(
      { input: { code: 'print(1)' } },
      new vsCodeStub.CancellationTokenSource().token,
    );
    expect(response?.confirmationMessages).to.not.be.undefined;
  });
});
