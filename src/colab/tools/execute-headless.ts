/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  KernelMessage,
  KernelManager,
  ServerConnection,
  SessionManager,
} from '@jupyterlab/services';
import type vscode from 'vscode';
import { traceMethod } from '../../common/logging/decorators';
import { AssignmentManager } from '../../jupyter/assignments';
import { ColabLanguageModelTool } from './base';

/**
 * Parameters for the ExecuteHeadlessTool.
 */
interface ExecuteHeadlessParams {
  /**
   * The Python code to execute headlessly on the Colab VM.
   */
  code: string;
}

/**
 * Tool to execute code headlessly on a Colab VM.
 */
export class ExecuteHeadlessTool extends ColabLanguageModelTool<ExecuteHeadlessParams> {
  /**
   * Creates a new ExecuteHeadlessTool.
   *
   * @param vs - The VS Code module.
   * @param assignmentManager - The assignment manager to use for finding the
   * latest server.
   */
  constructor(
    vs: typeof vscode,
    private readonly assignmentManager: AssignmentManager,
  ) {
    super(vs, 'Execute Headless');
  }

  /**
   * Executes code headlessly on a Colab VM.
   *
   * @param options - The invocation options, including input parameters.
   * @param _token - A cancellation token.
   * @returns A result containing the execution output (stdout, results,
   * errors).
   */
  @traceMethod
  async invoke(
    options: vscode.LanguageModelToolInvocationOptions<ExecuteHeadlessParams>,
    _token: vscode.CancellationToken,
  ): Promise<vscode.LanguageModelToolResult> {
    const { code } = options.input;

    const server = await this.assignmentManager.latestServer();
    if (!server) {
      throw new Error('No assigned Colab runtime found.');
    }

    const connection = server.connectionInformation;
    // The fetch and WebSocket implementations from the Jupyter extension
    // are typed as any or slightly incompatible with @jupyterlab/services.
    // We use eslint-disable here to acknowledge this necessary bridge
    // between two external APIs.
    /* eslint-disable @typescript-eslint/no-unsafe-assignment */
    const serverSettings: ServerConnection.ISettings =
      ServerConnection.makeSettings({
        baseUrl: connection.baseUrl.toString(),
        token: connection.token,
        WebSocket: connection.WebSocket,
        fetch: connection.fetch,
      });
    /* eslint-enable @typescript-eslint/no-unsafe-assignment */

    const kernelManager = new KernelManager({ serverSettings });
    const sessionManager = new SessionManager({
      serverSettings,
      kernelManager,
    });

    const session = await sessionManager.startNew({
      name: 'Agent Execution',
      path: `agent_${Date.now().toString()}.ipynb`,
      type: 'notebook',
      kernel: { name: 'python3' },
    });

    const kernel = session.kernel;
    if (!kernel) {
      throw new Error('Failed to start kernel.');
    }

    const outputs: string[] = [];
    const future = kernel.requestExecute({ code });

    future.onIOPub = (msg: KernelMessage.IIOPubMessage) => {
      if (KernelMessage.isStreamMsg(msg)) {
        outputs.push(msg.content.text);
      } else if (
        KernelMessage.isExecuteResultMsg(msg) ||
        KernelMessage.isDisplayDataMsg(msg)
      ) {
        const data = msg.content.data as Record<string, unknown>;
        const text = data['text/plain'];
        if (typeof text === 'string') {
          outputs.push(text);
        }
      } else if (KernelMessage.isErrorMsg(msg)) {
        const content = msg.content;
        outputs.push(
          `${content.ename}: ${content.evalue}\n${content.traceback.join('\n')}`,
        );
      }
    };

    await future.done;
    await session.shutdown();

    return new this.vs.LanguageModelToolResult([
      new this.vs.LanguageModelTextPart(outputs.join('\n')),
    ]);
  }

  /**
   * Returns whether this tool requires user consent.
   *
   * @param _params - The invocation parameters.
   * @returns Always true, as executing code can have side effects.
   */
  protected requiresConsent(_params: ExecuteHeadlessParams): boolean {
    return true;
  }

  /**
   * Returns the consent message to show to the user.
   *
   * @param params - The invocation parameters.
   * @returns A message containing the code to be executed.
   */
  protected getConsentMessage(params: ExecuteHeadlessParams): string {
    return `This will execute the following Python code on the Colab VM:\n\n\`\`\`python\n${params.code}\n\`\`\``;
  }
}
