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
 * Parameters for the ReadFileTool.
 */
interface ReadFileParams {
  /**
   * The path to the file to read on the Colab VM.
   */
  path: string;
}

/**
 * Tool to read a file from the assigned Colab VM.
 */
export class ReadFileTool extends ColabLanguageModelTool<ReadFileParams> {
  /**
   * Creates a new ReadFileTool.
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
    super(vs, 'Read File');
  }

  /**
   * Reads a file from the assigned Colab VM.
   *
   * @param options - The invocation options, including input parameters.
   * @param _token - A cancellation token.
   * @returns A result containing the file content.
   */
  @traceMethod
  async invoke(
    options: vscode.LanguageModelToolInvocationOptions<ReadFileParams>,
    _token: vscode.CancellationToken,
  ): Promise<vscode.LanguageModelToolResult> {
    const { path } = options.input;

    const server = await this.assignmentManager.latestServer();
    if (!server) {
      throw new Error('No assigned Colab runtime found.');
    }

    const contentsApi = await this.jupyterConnections.getOrCreate(
      server.endpoint,
    );
    const content = await contentsApi.get({ path, content: 1 });

    if (content.type !== 'file' && content.type !== 'notebook') {
      throw new Error(`Path '${path}' is not a file (type: ${content.type})`);
    }

    return new this.vs.LanguageModelToolResult([
      new this.vs.LanguageModelTextPart(content.content as string),
    ]);
  }

  /**
   * Returns whether this tool requires user consent.
   *
   * @param _params - The invocation parameters.
   * @returns Always false, as reading a file is non-destructive.
   */
  protected requiresConsent(_params: ReadFileParams): boolean {
    return false;
  }

  /**
   * Returns the consent message to show to the user.
   *
   * @param _params - The invocation parameters.
   * @returns An empty string, as no consent is required.
   */
  protected getConsentMessage(_params: ReadFileParams): string {
    return '';
  }
}
