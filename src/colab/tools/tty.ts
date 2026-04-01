/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { randomUUID } from 'crypto';
import { PageConfig } from '@jupyterlab/coreutils';
import {
  ServerConnection,
  Terminal,
  TerminalManager,
} from '@jupyterlab/services';
import { ITerminalConnection } from '@jupyterlab/services/lib/terminal/terminal';
import type vscode from 'vscode';
import { log } from '../../common/logging';
import { traceMethod } from '../../common/logging/decorators';
import { AssignmentManager } from '../../jupyter/assignments';
import { ColabLanguageModelTool } from './base';

/**
 * Parameters for the TtyTool.
 */
interface TtyParams {
  /**
   * The terminal command to execute on the Colab VM.
   */
  command: string;
}

/**
 * Tool to execute a terminal command on a Colab VM.
 */
export class TtyTool extends ColabLanguageModelTool<TtyParams> {
  /**
   * Creates a new TtyTool.
   *
   * @param vs - The VS Code module.
   * @param assignmentManager - The assignment manager to use for finding the
   * latest server.
   */
  constructor(
    vs: typeof vscode,
    private readonly assignmentManager: AssignmentManager,
  ) {
    super(vs, 'Terminal Command');
  }

  /**
   * Executes a terminal command on a Colab VM.
   *
   * @param options - The invocation options, including input parameters.
   * @param _token - A cancellation token.
   * @returns A result containing the command's stdout.
   */
  @traceMethod
  async invoke(
    options: vscode.LanguageModelToolInvocationOptions<TtyParams>,
    _token: vscode.CancellationToken,
  ): Promise<vscode.LanguageModelToolResult> {
    const { command } = options.input;

    const server = await this.assignmentManager.latestServer();
    if (!server) {
      throw new Error('No assigned Colab runtime found.');
    }

    const connection = server.connectionInformation;
    // The fetch and WebSocket implementations from the Jupyter extension
    // are typed as any or slightly incompatible with @jupyterlab/services.
    // We use eslint-disable here to acknowledge this necessary bridge
    // between two external APIs.
    /* eslint-disable @typescript-eslint/no-unsafe-assignment */
    const serverSettings: ServerConnection.ISettings =
      ServerConnection.makeSettings({
        baseUrl: connection.baseUrl.toString(),
        // The custom ws and fetch impl slaps the auth info along.
        // token: connection.token,
        WebSocket: connection.WebSocket,
        fetch: connection.fetch,
      });
    /* eslint-enable @typescript-eslint/no-unsafe-assignment */

    // Bypass the `@jupyterlab/services` check for terminal availability.
    // In our VS Code extension environment, `PageConfig` is not populated
    // with typical Jupyter HTML page data, causing `isAvailable` to fail.
    PageConfig.setOption('terminalsAvailable', 'true');

    const terminalManager = new TerminalManager({ serverSettings });
    let session: ITerminalConnection;
    try {
      session = await terminalManager.startNew();
    } catch (err) {
      const prefix = `Failed to start terminal session for command "${command}"`;
      const e = new Error(
        `${prefix}: ${err instanceof Error ? err.message : String(err)}`,
      );
      log.error(prefix, err);
      throw e;
    }

    const outputs: string[] = [];
    const timeoutMs = 60000; // 60 seconds
    let timeoutId: ReturnType<typeof setTimeout>;

    const startMarker = randomUUID();
    const endMarker = randomUUID();
    const start1 = startMarker.slice(0, 18);
    const start2 = startMarker.slice(18);
    const end1 = endMarker.slice(0, 18);
    const end2 = endMarker.slice(18);

    const donePromise = new Promise<void>((resolve, reject) => {
      const handler = (
        _: Terminal.ITerminalConnection,
        msg: Terminal.IMessage,
      ) => {
        if (msg.type === 'stdout' && msg.content) {
          const text = msg.content[0];
          if (typeof text === 'string') {
            outputs.push(text);
            if (outputs.join('').includes(endMarker)) {
              cleanup();
              resolve();
            }
          }
        }
      };

      const d1 = _token.onCancellationRequested(() => {
        cleanup();
        reject(new Error('Operation cancelled'));
      });

      timeoutId = setTimeout(() => {
        cleanup();
        reject(new Error(`Command timed out after ${timeoutMs.toString()}ms`));
      }, timeoutMs);

      function cleanup() {
        session.messageReceived.disconnect(handler);
        d1.dispose();
        clearTimeout(timeoutId);
      }

      session.messageReceived.connect(handler);
    });

    // We use a marker to know when the command is finished.
    session.send({
      type: 'stdin',
      content: [
        `echo "${start1}""${start2}" ; (${command}) ; echo "${end1}""${end2}"\n`,
      ],
    });

    try {
      await donePromise;
    } finally {
      await session.shutdown();
    }

    const fullOutput = outputs.join('');
    let cleanedOutput = fullOutput;

    const startIndex = fullOutput.indexOf(startMarker);
    const endIndex = fullOutput.indexOf(endMarker);

    if (startIndex !== -1 && endIndex !== -1 && endIndex > startIndex) {
      cleanedOutput = fullOutput.substring(
        startIndex + startMarker.length,
        endIndex,
      );
    } else {
      // Fallback
      cleanedOutput = fullOutput.split(endMarker)[0];
    }

    // Strip ANSI escape codes
    // eslint-disable-next-line no-control-regex
    const ansiRegex = /\x1B(?:[@-Z\\-_]|\[[0-?]*[ -/]*[@-~])/g;
    const noAnsiOutput = cleanedOutput.replace(ansiRegex, '').trim();

    return new this.vs.LanguageModelToolResult([
      new this.vs.LanguageModelTextPart(noAnsiOutput),
    ]);
  }

  /**
   * Returns whether this tool requires user consent.
   *
   * @param _params - The invocation parameters.
   * @returns Always true, as executing terminal commands can have side effects.
   */
  protected requiresConsent(_params: TtyParams): boolean {
    return true;
  }

  /**
   * Returns the consent message to show to the user.
   *
   * @param params - The invocation parameters.
   * @returns A message containing the command to be executed.
   */
  protected getConsentMessage(params: TtyParams): string {
    return `This will execute the following terminal command on the Colab VM:\n\n\`\`\`bash\n${params.command}\n\`\`\``;
  }
}
