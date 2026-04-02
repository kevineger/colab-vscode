/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import type vscode from 'vscode';

/**
 * Base class for Colab language model tools.
 */

/* eslint-disable jsdoc/check-tag-names */

/**
 * A base class for language model tools that interact with Colab. Provides
 * common functionality such as user consent handling.
 *
 * @typeParam T - The type of the tool's input parameters.
 */
export abstract class ColabLanguageModelTool<T extends object>
  implements vscode.LanguageModelTool<T>
{
  /**
   * Creates a new ColabLanguageModelTool.
   *
   * @param vs - The VS Code module.
   * @param toolName - The name of the tool, used in consent messages.
   */
  constructor(
    protected readonly vs: typeof vscode,
    protected readonly toolName: string,
  ) {}

  /**
   * Invokes the tool.
   */
  abstract invoke(
    options: vscode.LanguageModelToolInvocationOptions<T>,
    token: vscode.CancellationToken,
  ): Promise<vscode.LanguageModelToolResult>;

  /**
   * Prepares the invocation, including user consent if required.
   *
   * @param options - The invocation preparation options, including input
   * parameters.
   * @param _token - An unused cancellation token.
   * @returns A prepared invocation result with optional confirmation messages.
   */
  prepareInvocation(
    options: vscode.LanguageModelToolInvocationPrepareOptions<T>,
    _token: vscode.CancellationToken,
  ): vscode.ProviderResult<vscode.PreparedToolInvocation> {
    if (!this.requiresConsent(options.input)) {
      return {};
    }

    return {
      confirmationMessages: {
        title: `Colab: ${this.toolName}`,
        message: new this.vs.MarkdownString(
          this.getConsentMessage(options.input),
        ),
      },
    };
  }

  /**
   * Returns whether this tool requires user consent for the given parameters.
   */
  protected abstract requiresConsent(params: T): boolean;

  /**
   * Returns the message to show to the user for consent.
   */
  protected abstract getConsentMessage(params: T): string;
}
