/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  ServerConnection,
  Terminal,
  TerminalManager,
} from '@jupyterlab/services';
import type vscode from 'vscode';
import { traceMethod } from '../../common/logging/decorators';
import { AssignmentManager } from '../../jupyter/assignments';
import { ColabLanguageModelTool } from './base';

/**
 * Parameters for the TtyTool.
 */
interface TtyParams {
  /**
   * The terminal command to execute on the Colab VM.
   */
  command: string;
}

/**
 * Tool to execute a terminal command on a Colab VM.
 */
export class TtyTool extends ColabLanguageModelTool<TtyParams> {
  /**
   * Creates a new TtyTool.
   *
   * @param vs - The VS Code module.
   * @param assignmentManager - The assignment manager to use for finding the
   * latest server.
   */
  constructor(
    vs: typeof vscode,
    private readonly assignmentManager: AssignmentManager,
  ) {
    super(vs, 'Terminal Command');
  }

  /**
   * Executes a terminal command on a Colab VM.
   *
   * @param options - The invocation options, including input parameters.
   * @param _token - A cancellation token.
   * @returns A result containing the command's stdout.
   */
  @traceMethod
  async invoke(
    options: vscode.LanguageModelToolInvocationOptions<TtyParams>,
    _token: vscode.CancellationToken,
  ): Promise<vscode.LanguageModelToolResult> {
    const { command } = options.input;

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

    const terminalManager = new TerminalManager({ serverSettings });
    const session = await terminalManager.startNew();

    const outputs: string[] = [];
    const donePromise = new Promise<void>((resolve) => {
      const handler = (
        _: Terminal.ITerminalConnection,
        msg: Terminal.IMessage,
      ) => {
        if (msg.type === 'stdout' && msg.content) {
          const text = msg.content[0];
          if (typeof text === 'string') {
            outputs.push(text);
            if (text.includes('__TTY_DONE__')) {
              session.messageReceived.disconnect(handler);
              resolve();
            }
          }
        }
      };
      session.messageReceived.connect(handler);
    });

    // We use a marker to know when the command is finished.
    session.send({
      type: 'stdin',
      content: [`(${command}) ; echo "__TTY_DONE__"\n`],
    });

    // Wait for completion.
    // TODO: Implement a timeout mechanism.
    await donePromise;

    await session.shutdown();

    const fullOutput = outputs.join('');
    const cleanedOutput = fullOutput.split('__TTY_DONE__')[0].trim();

    return new this.vs.LanguageModelToolResult([
      new this.vs.LanguageModelTextPart(cleanedOutput),
    ]);
  }

  /**
   * Returns whether this tool requires user consent.
   *
   * @param _params - The invocation parameters.
   * @returns Always true, as executing terminal commands can have side effects.
   */
  protected requiresConsent(_params: TtyParams): boolean {
    return true;
  }

  /**
   * Returns the consent message to show to the user.
   *
   * @param params - The invocation parameters.
   * @returns A message containing the command to be executed.
   */
  protected getConsentMessage(params: TtyParams): string {
    return `This will execute the following terminal command on the Colab VM:\n\n\`\`\`bash\n${params.command}\n\`\`\``;
  }
}
