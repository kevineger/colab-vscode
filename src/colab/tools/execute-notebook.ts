/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { Jupyter } from '@vscode/jupyter-extension';
import type vscode from 'vscode';
import { traceMethod } from '../../common/logging/decorators';
import { ColabLanguageModelTool } from './base';

/**
 * Parameters for the ExecuteNotebookTool.
 */
interface ExecuteNotebookParams {
  /**
   * The Python code to execute in the active notebook editor.
   */
  code: string;
}

/**
 * Tool to execute code in the active VS Code notebook editor.
 */
export class ExecuteNotebookTool extends ColabLanguageModelTool<ExecuteNotebookParams> {
  /**
   * Creates a new ExecuteNotebookTool.
   *
   * @param vs - The VS Code module.
   * @param jupyter - The Jupyter extension API.
   */
  constructor(
    vs: typeof vscode,
    private readonly jupyter: Jupyter,
  ) {
    super(vs, 'Execute Notebook');
  }

  /**
   * Executes code in the active VS Code notebook editor.
   *
   * @param options - The invocation options, including input parameters.
   * @param token - A cancellation token.
   * @returns A result containing the execution output.
   */
  @traceMethod
  async invoke(
    options: vscode.LanguageModelToolInvocationOptions<ExecuteNotebookParams>,
    token: vscode.CancellationToken,
  ): Promise<vscode.LanguageModelToolResult> {
    const { code } = options.input;

    const editor = this.vs.window.activeNotebookEditor;
    if (!editor) {
      throw new Error('No active notebook editor found.');
    }

    const kernel = await this.jupyter.kernels.getKernel(editor.notebook.uri);
    if (!kernel) {
      throw new Error('No kernel found for the active notebook.');
    }

    const outputs: string[] = [];
    for await (const output of kernel.executeCode(code, token)) {
      for (const item of output.items) {
        // Standard Jupyter stream mime types.
        if (
          item.mime === 'application/x.notebook.stream.stdout' ||
          item.mime === 'application/x.notebook.stream.stderr' ||
          item.mime === 'text/plain'
        ) {
          outputs.push(new TextDecoder().decode(item.data));
        }
      }
    }

    return new this.vs.LanguageModelToolResult([
      new this.vs.LanguageModelTextPart(outputs.join('\n')),
    ]);
  }

  /**
   * Returns whether this tool requires user consent.
   *
   * @param _params - The invocation parameters.
   * @returns Always true, as executing code in a notebook can have side
   * effects.
   */
  protected requiresConsent(_params: ExecuteNotebookParams): boolean {
    return true;
  }

  /**
   * Returns the consent message to show to the user.
   *
   * @param params - The invocation parameters.
   * @returns A message containing the code to be executed.
   */
  protected getConsentMessage(params: ExecuteNotebookParams): string {
    return `This will execute the following Python code in your active notebook:\n\n\`\`\`python\n${params.code}\n\`\`\``;
  }
}
