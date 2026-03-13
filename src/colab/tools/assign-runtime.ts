/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import type vscode from 'vscode';
import { traceMethod } from '../../common/logging/decorators';
import { AssignmentManager } from '../../jupyter/assignments';
import {
  Variant,
  Shape,
  variantToMachineType,
  shapeToMachineShape,
} from '../api';
import { ColabLanguageModelTool } from './base';

/**
 * Parameters for the AssignRuntimeTool.
 */
interface AssignRuntimeParams {
  /**
   * The runtime variant (e.g., 'GPU', 'TPU').
   */
  variant?: string;
  /**
   * The accelerator type (e.g., 'T4', 'L4', 'A100').
   */
  accelerator?: string;
  /**
   * The machine shape (e.g., 'high-mem').
   */
  shape?: string;
  /**
   * The runtime version.
   */
  version?: string;
  /**
   * An optional alias for the runtime.
   */
  alias?: string;
}

/**
 * Tool to provision a new Colab runtime.
 */
export class AssignServerTool extends ColabLanguageModelTool<AssignRuntimeParams> {
  /**
   * Creates a new AssignRuntimeTool.
   *
   * @param vs - The VS Code module.
   * @param assignmentManager - The assignment manager to use for provisioning.
   */
  constructor(
    vs: typeof vscode,
    private readonly assignmentManager: AssignmentManager,
  ) {
    super(vs, 'Assign Runtime');
  }

  /**
   * Provisions a new Colab runtime based on the provided parameters.
   *
   * @param options - The invocation options, including input parameters.
   * @param _token - A cancellation token.
   * @returns A result indicating the successful assignment of the runtime.
   */
  @traceMethod
  async invoke(
    options: vscode.LanguageModelToolInvocationOptions<AssignRuntimeParams>,
    _token: vscode.CancellationToken,
  ): Promise<vscode.LanguageModelToolResult> {
    const params = options.input;
    const availableDescriptors =
      await this.assignmentManager.getAvailableServerDescriptors();

    const variant = this.mapVariant(params.variant);
    const shape = this.mapShape(params.shape);
    const accelerator = params.accelerator?.toUpperCase();

    const matches = availableDescriptors.filter((d) => {
      if (d.variant !== variant) {
        return false;
      }
      if (accelerator && d.accelerator !== accelerator) {
        return false;
      }
      // If accelerator is not provided, we only match descriptors without an
      // accelerator (CPU) OR if the variant is GPU/TPU, we might want to be
      // more flexible, but for now let's be strict to avoid assigning the
      // wrong thing.
      if (!accelerator && d.accelerator && variant !== Variant.DEFAULT) {
        return false;
      }

      const descriptorShape = d.shape ?? Shape.STANDARD;
      if (descriptorShape !== shape) {
        return false;
      }
      return true;
    });

    if (matches.length === 0) {
      const availableList = availableDescriptors
        .map((d) => {
          const v = variantToMachineType(d.variant);
          const a = d.accelerator ? ` ${d.accelerator}` : '';
          const s =
            d.shape !== undefined ? ` (${shapeToMachineShape(d.shape)})` : '';
          return `- ${v}${a}${s}`;
        })
        .join('\n');

      return new this.vs.LanguageModelToolResult([
        new this.vs.LanguageModelTextPart(
          `The requested runtime configuration is not available. Available configurations are:\n${availableList}`,
        ),
      ]);
    }

    const descriptor = matches[0];
    const label =
      params.alias ??
      (await this.assignmentManager.getDefaultLabel(
        descriptor.variant,
        descriptor.accelerator,
      ));

    const server = await this.assignmentManager.assignServer({
      ...descriptor,
      label,
      version: params.version,
    });

    return new this.vs.LanguageModelToolResult([
      new this.vs.LanguageModelTextPart(
        `Successfully assigned Colab runtime: ${server.label} (${server.endpoint})`,
      ),
    ]);
  }

  /**
   * Returns whether this tool requires user consent.
   *
   * @param _params - The invocation parameters.
   * @returns Always true, as provisioning a runtime can consume credits.
   */
  protected requiresConsent(_params: AssignRuntimeParams): boolean {
    return true;
  }

  /**
   * Returns the consent message to show to the user.
   *
   * @param params - The invocation parameters.
   * @returns A message describing the runtime to be provisioned.
   */
  protected getConsentMessage(params: AssignRuntimeParams): string {
    const accelerator = params.accelerator ?? 'CPU';
    return `This will provision a new Colab runtime with **${accelerator}** accelerator. This may consume Colab Compute Units.`;
  }

  private mapVariant(variant?: string): Variant {
    switch (variant?.toUpperCase()) {
      case 'GPU':
        return Variant.GPU;
      case 'TPU':
        return Variant.TPU;
      default:
        return Variant.DEFAULT;
    }
  }

  private mapShape(shape?: string): Shape {
    switch (shape?.toLowerCase()) {
      case 'high-mem':
        return Shape.HIGHMEM;
      default:
        return Shape.STANDARD;
    }
  }
}
