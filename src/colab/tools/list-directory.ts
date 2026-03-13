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
 * Parameters for the ListDirectoryTool.
 */
interface ListDirectoryParams {
  /**
   * The path to the directory to list on the Colab VM.
   */
  path: string;
}

/**
 * Tool to list directory contents on the assigned Colab VM.
 */
export class ListDirectoryTool extends ColabLanguageModelTool<ListDirectoryParams> {
  /**
   * Creates a new ListDirectoryTool.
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
    super(vs, 'List Directory');
  }

  /**
   * Lists directory contents on the assigned Colab VM.
   *
   * @param options - The invocation options, including input parameters.
   * @param _token - A cancellation token.
   * @returns A result containing JSON-formatted directory entries.
   */
  @traceMethod
  async invoke(
    options: vscode.LanguageModelToolInvocationOptions<ListDirectoryParams>,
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

    if (content.type !== 'directory' || !Array.isArray(content.content)) {
      throw new Error(
        `Path '${path}' is not a directory (type: ${content.type})`,
      );
    }

    const entries = content.content.map((entry) => ({
      name: entry.name,
      type: entry.type,
      size: entry.size,
      last_modified: entry.lastModified,
    }));

    return new this.vs.LanguageModelToolResult([
      new this.vs.LanguageModelTextPart(JSON.stringify(entries, null, 2)),
    ]);
  }

  /**
   * Returns whether this tool requires user consent.
   *
   * @param _params - The invocation parameters.
   * @returns Always false, as listing a directory is non-destructive.
   */
  protected requiresConsent(_params: ListDirectoryParams): boolean {
    return false;
  }

  /**
   * Returns the consent message to show to the user.
   *
   * @param _params - The invocation parameters.
   * @returns An empty string, as no consent is required.
   */
  protected getConsentMessage(_params: ListDirectoryParams): string {
    return '';
  }
}
