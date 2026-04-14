/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { ColabClient } from '../../colab/client';
import { ToolResult } from './server-status';

/**
 * Unassigns a Colab runtime server.
 *
 * Calls `colabClient.unassign` to release the runtime at the given
 * endpoint.
 *
 * @param params - The tool parameters containing the `endpoint` to unassign.
 * @param colabClient - The Colab API client.
 * @returns A {@link ToolResult} confirming the runtime was unassigned.
 */
export async function handleUnassignServer(
  params: { endpoint: string },
  colabClient: ColabClient,
): Promise<ToolResult> {
  await colabClient.unassign(params.endpoint);

  return {
    content: [
      {
        type: 'text',
        text: `Successfully unassigned Colab runtime: ${params.endpoint}`,
      },
    ],
  };
}
