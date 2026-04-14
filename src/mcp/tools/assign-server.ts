/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { randomUUID } from 'crypto';
import { Shape, Variant, variantToMachineType } from '../../colab/api';
import { ColabClient } from '../../colab/client';
import { ToolResult } from './server-status';

/**
 * Parameters accepted by the assign-server tool.
 */
interface AssignServerParams {
  /** The machine variant (e.g. 'GPU', 'TPU'). Defaults to CPU. */
  variant?: string;
  /** A specific accelerator model (e.g. 'T4', 'A100'). */
  accelerator?: string;
  /** The machine shape (e.g. 'high-mem'). Defaults to standard. */
  shape?: string;
  /** The runtime version label. */
  version?: string;
  /** An optional alias for the notebook hash. */
  alias?: string;
}

/**
 * Maps a user-facing variant string to the {@link Variant} enum.
 *
 * @param variant - The variant string from tool parameters.
 * @returns The corresponding {@link Variant} enum value.
 */
function mapVariant(variant?: string): Variant {
  switch (variant) {
    case 'GPU':
      return Variant.GPU;
    case 'TPU':
      return Variant.TPU;
    default:
      return Variant.DEFAULT;
  }
}

/**
 * Maps a user-facing shape string to the {@link Shape} enum.
 *
 * @param shape - The shape string from tool parameters.
 * @returns The corresponding {@link Shape} enum value.
 */
function mapShape(shape?: string): Shape {
  switch (shape) {
    case 'high-mem':
      return Shape.HIGHMEM;
    default:
      return Shape.STANDARD;
  }
}

/**
 * Assigns a new Colab runtime server.
 *
 * Generates a notebook hash, maps the user-provided variant and shape
 * strings to their enum equivalents, and calls `colabClient.assign`
 * to provision or reuse a runtime. Returns a success message with the
 * machine label and endpoint.
 *
 * @param params - The tool parameters for server assignment.
 * @param colabClient - The Colab API client.
 * @returns A {@link ToolResult} confirming the assignment with the
 * endpoint and machine type label.
 */
export async function handleAssignServer(
  params: AssignServerParams,
  colabClient: ColabClient,
): Promise<ToolResult> {
  const variant = mapVariant(params.variant);
  const shape = mapShape(params.shape);
  const notebookHash = randomUUID();

  const { assignment } = await colabClient.assign(notebookHash, {
    variant,
    accelerator: params.accelerator,
    shape,
    version: params.version,
  });

  const label = variantToMachineType(variant);

  return {
    content: [
      {
        type: 'text',
        text: `Successfully assigned ${label} Colab runtime: ${assignment.endpoint}`,
      },
    ],
  };
}
