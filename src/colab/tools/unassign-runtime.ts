/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import type vscode from 'vscode';
import { traceMethod } from '../../common/logging/decorators';
import { AssignmentManager } from '../../jupyter/assignments';
import { ColabLanguageModelTool } from './base';

/**
 * Parameters for the UnassignRuntimeTool.
 */
interface UnassignRuntimeParams {
  /**
   * The endpoint of the runtime to terminate.
   */
  endpoint: string;
}

/**
 * Tool to terminate a Colab runtime.
 */
export class UnassignRuntimeTool extends ColabLanguageModelTool<UnassignRuntimeParams> {
  /**
   * Creates a new UnassignRuntimeTool.
   *
   * @param vs - The VS Code module.
   * @param assignmentManager - The assignment manager to use for unassignment.
   */
  constructor(
    vs: typeof vscode,
    private readonly assignmentManager: AssignmentManager,
  ) {
    super(vs, 'Unassign Runtime');
  }

  /**
   * Terminates a Colab runtime based on the provided endpoint.
   *
   * @param options - The invocation options, including input parameters.
   * @param _token - A cancellation token.
   * @returns A result indicating the successful unassignment of the runtime.
   */
  @traceMethod
  async invoke(
    options: vscode.LanguageModelToolInvocationOptions<UnassignRuntimeParams>,
    _token: vscode.CancellationToken,
  ): Promise<vscode.LanguageModelToolResult> {
    const { endpoint } = options.input;

    const servers = await this.assignmentManager.getServers('all');
    const server =
      servers.assigned.find((s) => s.endpoint === endpoint) ??
      servers.unowned.find((s) => s.endpoint === endpoint);

    if (!server) {
      throw new Error(`No server found with endpoint: ${endpoint}`);
    }

    await this.assignmentManager.unassignServer(server);

    return new this.vs.LanguageModelToolResult([
      new this.vs.LanguageModelTextPart(
        `Successfully unassigned Colab runtime: ${server.endpoint}`,
      ),
    ]);
  }

  /**
   * Returns whether this tool requires user consent.
   *
   * @param _params - The invocation parameters.
   * @returns Always true, as terminating a runtime can lose work.
   */
  protected requiresConsent(_params: UnassignRuntimeParams): boolean {
    return true;
  }

  /**
   * Returns the consent message to show to the user.
   *
   * @param params - The invocation parameters.
   * @returns A message describing the runtime to be terminated.
   */
  protected getConsentMessage(params: UnassignRuntimeParams): string {
    return `This will terminate the Colab runtime at **${params.endpoint}**. Any unsaved work on the VM will be lost.`;
  }
}
