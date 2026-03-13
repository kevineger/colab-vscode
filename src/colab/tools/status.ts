/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import type vscode from 'vscode';
import { traceMethod } from '../../common/logging/decorators';
import { AssignmentManager } from '../../jupyter/assignments';
import { ColabClient } from '../client';
import { ColabLanguageModelTool } from './base';

/**
 * Tool to retrieve Colab runtime status and quota.
 */
export class StatusTool extends ColabLanguageModelTool<object> {
  /**
   * Creates a new StatusTool.
   *
   * @param vs - The VS Code module.
   * @param colabClient - The Colab client to use for retrieving user info.
   * @param assignmentManager - The assignment manager to use for retrieving
   * servers.
   */
  constructor(
    vs: typeof vscode,
    private readonly colabClient: ColabClient,
    private readonly assignmentManager: AssignmentManager,
  ) {
    super(vs, 'Runtime Status');
  }

  /**
   * Retrieves Colab runtime status and quota information.
   *
   * @param _options - The invocation options.
   * @param _token - A cancellation token.
   * @returns A result containing JSON-formatted status and quota information.
   */
  @traceMethod
  async invoke(
    _options: vscode.LanguageModelToolInvocationOptions<object>,
    _token: vscode.CancellationToken,
  ): Promise<vscode.LanguageModelToolResult> {
    const [userInfo, servers] = await Promise.all([
      this.colabClient.getConsumptionUserInfo(),
      this.assignmentManager.getServers('all'),
    ]);

    const activeServers = [
      ...servers.assigned.map((s) => ({
        label: s.label,
        endpoint: s.endpoint,
        accelerator: s.accelerator,
        variant: s.variant,
      })),
      ...servers.unowned.map((s) => ({
        label: s.label,
        endpoint: s.endpoint,
        accelerator: s.accelerator,
        variant: s.variant,
      })),
    ];

    const result = {
      subscriptionTier: userInfo.subscriptionTier,
      paidComputeUnitsBalance: userInfo.paidComputeUnitsBalance,
      consumptionRateHourly: userInfo.consumptionRateHourly,
      activeAssignments: activeServers,
    };

    return new this.vs.LanguageModelToolResult([
      new this.vs.LanguageModelTextPart(JSON.stringify(result, null, 2)),
    ]);
  }

  /**
   * Returns whether this tool requires user consent.
   *
   * @param _params - The invocation parameters.
   * @returns Always false, as retrieving status is non-destructive and doesn't
   * consume significant resources.
   */
  protected requiresConsent(_params: object): boolean {
    return false;
  }

  /**
   * Returns the consent message to show to the user.
   *
   * @param _params - The invocation parameters.
   * @returns An empty string, as no consent is required.
   */
  protected getConsentMessage(_params: object): string {
    return '';
  }
}
