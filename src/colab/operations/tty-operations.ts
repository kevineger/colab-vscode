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
import { log } from '../../common/logging/index.js';

/**
 * Interface for Jupyter server connection information required to start
 * a terminal.
 */
export interface TtyConnectionInformation {
  /** The base URL of the Jupyter server. */
  baseUrl: { toString(): string } | string;
  /** Custom WebSocket constructor if needed. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  WebSocket?: any;
  /** Custom fetch implementation if needed. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  fetch?: any;
}

/**
 * Executes a terminal command on the specified Jupyter server.
 *
 * @param connection - The Jupyter server connection information.
 * @param command - The terminal command to execute.
 * @param abortSignal - Optional AbortSignal to cancel the operation.
 * @returns A promise that resolves to the command's standard output.
 */
export async function ttyOperation(
  connection: TtyConnectionInformation,
  command: string,
  abortSignal?: AbortSignal,
): Promise<string> {
  /* eslint-disable @typescript-eslint/no-unsafe-assignment */
  const serverSettings: ServerConnection.ISettings =
    ServerConnection.makeSettings({
      baseUrl: connection.baseUrl.toString(),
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

    let abortHandler: (() => void) | undefined;
    if (abortSignal) {
      abortHandler = () => {
        cleanup();
        reject(new Error('Operation cancelled'));
      };
      abortSignal.addEventListener('abort', abortHandler);
    }

    timeoutId = setTimeout(() => {
      cleanup();
      reject(new Error(`Command timed out after ${timeoutMs.toString()}ms`));
    }, timeoutMs);

    function cleanup() {
      session.messageReceived.disconnect(handler);
      if (abortSignal && abortHandler) {
        abortSignal.removeEventListener('abort', abortHandler);
      }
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

  return noAnsiOutput;
}
