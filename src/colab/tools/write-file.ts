/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import type vscode from 'vscode';
import { traceMethod } from '../../common/logging/decorators';
import { AssignmentManager } from '../../jupyter/assignments';
import { JupyterConnectionManager } from '../../jupyter/contents/sessions';
import { ColabLanguageModelTool } from './base';

/**
 * Parameters for the WriteFileTool.
 */
interface WriteFileParams {
  /**
   * The path where the file should be written on the Colab VM.
   */
  path: string;
  /**
   * The content to write to the file.
   */
  content: string;
}

/**
 * Tool to write a file to the assigned Colab VM.
 */
export class WriteFileTool extends ColabLanguageModelTool<WriteFileParams> {
  /**
   * Creates a new WriteFileTool.
   *
   * @param vs - The VS Code module.
   * @param assignmentManager - The assignment manager to use for finding the
   * latest server.
   * @param jupyterConnections - The Jupyter connection manager to use for
   * communicating with the server.
   */
  constructor(
    vs: typeof vscode,
    private readonly assignmentManager: AssignmentManager,
    private readonly jupyterConnections: JupyterConnectionManager,
  ) {
    super(vs, 'Write File');
  }

  /**
   * Writes a file to the assigned Colab VM.
   *
   * @param options - The invocation options, including input parameters.
   * @param _token - A cancellation token.
   * @returns A result indicating the successful writing of the file.
   */
  @traceMethod
  async invoke(
    options: vscode.LanguageModelToolInvocationOptions<WriteFileParams>,
    _token: vscode.CancellationToken,
  ): Promise<vscode.LanguageModelToolResult> {
    const { path, content } = options.input;

    const server = await this.assignmentManager.latestServer();
    if (!server) {
      throw new Error('No assigned Colab runtime found.');
    }

    const contentsApi = await this.jupyterConnections.getOrCreate(
      server.endpoint,
    );
    await contentsApi.save({
      path,
      model: {
        content,
        type: 'file',
        format: 'text',
      },
    });

    return new this.vs.LanguageModelToolResult([
      new this.vs.LanguageModelTextPart(`Successfully wrote file: ${path}`),
    ]);
  }

  /**
   * Returns whether this tool requires user consent.
   *
   * @param _params - The invocation parameters.
   * @returns Always true, as writing a file can overwrite existing data.
   */
  protected requiresConsent(_params: WriteFileParams): boolean {
    return true;
  }

  /**
   * Returns the consent message to show to the user.
   *
   * @param params - The invocation parameters.
   * @returns A message describing the file to be written.
   */
  protected getConsentMessage(params: WriteFileParams): string {
    return `This will write a file to **${params.path}** on the Colab VM.`;
  }
}
