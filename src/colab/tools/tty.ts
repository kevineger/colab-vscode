/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import type vscode from 'vscode';
import { traceMethod } from '../../common/logging/decorators';
import { AssignmentManager } from '../../jupyter/assignments';
import { ttyOperation } from '../operations/tty-operations';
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

    const abortController = new AbortController();
    const disposable = _token.onCancellationRequested(() => {
      abortController.abort();
    });

    try {
      const output = await ttyOperation(
        server.connectionInformation,
        command,
        abortController.signal,
      );

      return new this.vs.LanguageModelToolResult([
        new this.vs.LanguageModelTextPart(output),
      ]);
    } finally {
      disposable.dispose();
    }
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
