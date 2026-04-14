/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { ColabClient } from '../../colab/client';

/**
 * The result type for all MCP tool handlers.
 *
 * The index signature is required for compatibility with the MCP
 * SDK's `CallToolResult` type, which is inferred from a Zod schema
 * and includes `[x: string]: unknown`.
 */
export interface ToolResult {
  /** Allow additional properties for MCP SDK compatibility. */
  [key: string]: unknown;
  /** The content parts returned by the tool. */
  content: { type: 'text'; text: string }[];
}

/**
 * Retrieves Colab runtime status and quota information.
 *
 * Calls `getConsumptionUserInfo` and `listAssignments` in parallel and
 * returns a JSON summary of the user's subscription tier, compute-unit
 * balance, hourly consumption rate, and active assignments.
 *
 * @param colabClient - The Colab API client.
 * @returns A {@link ToolResult} containing JSON-formatted status information.
 */
export async function handleServerStatus(
  colabClient: ColabClient,
): Promise<ToolResult> {
  const [userInfo, assignments] = await Promise.all([
    colabClient.getConsumptionUserInfo(),
    colabClient.listAssignments(),
  ]);

  const result = {
    subscriptionTier: userInfo.subscriptionTier,
    paidComputeUnitsBalance: userInfo.paidComputeUnitsBalance,
    consumptionRateHourly: userInfo.consumptionRateHourly,
    activeAssignments: assignments.map((a) => ({
      endpoint: a.endpoint,
      accelerator: a.accelerator,
      variant: a.variant,
      machineShape: a.machineShape,
    })),
  };

  return {
    content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
  };
}
