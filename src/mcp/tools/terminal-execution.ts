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
import { ConnectionResolver } from '../connection';
import { ToolResult } from './server-status';

/**
 * A factory that creates a terminal manager from server connection settings.
 *
 * Used for dependency injection so tests can provide stubs without
 * instantiating a real {@link TerminalManager}.
 */
export type TerminalManagerFactory = (
  settings: ServerConnection.ISettings,
) => Pick<TerminalManager, 'startNew'>;

/**
 * The default factory that creates a real {@link TerminalManager}.
 *
 * @param settings - Jupyter server connection settings.
 * @returns A {@link TerminalManager} bound to the given settings.
 */
const defaultFactory: TerminalManagerFactory = (settings) =>
  new TerminalManager({ serverSettings: settings });

/** Timeout in milliseconds for terminal command execution. */
const TIMEOUT_MS = 60000;

/**
 * Regex to strip ANSI escape codes from terminal output.
 *
 * Matches standard 7-bit C1 escape sequences.
 */
// eslint-disable-next-line no-control-regex
const ANSI_REGEX = /\x1B(?:[@-Z\\-_]|\[[0-?]*[ -/]*[@-~])/g;

/**
 * Executes a terminal command on a Colab runtime.
 *
 * Resolves the active Colab connection, starts a terminal session,
 * sends the command wrapped in UUID start/end markers, collects
 * output until the end marker is seen, strips ANSI escape codes,
 * and shuts down the terminal session.
 *
 * @param params - The tool parameters containing a `command` property.
 * @param resolver - Resolves the active Colab runtime connection.
 * @param createTerminalManager - Optional factory for creating a terminal
 * manager. Defaults to creating a real {@link TerminalManager}.
 * @returns A {@link ToolResult} containing the cleaned command output.
 * @throws Error if no active Colab runtime is found.
 * @throws Error if the terminal session fails to start.
 * @throws Error if the command times out after 60 seconds.
 */
export async function handleTerminalExecution(
  params: { command: string },
  resolver: ConnectionResolver,
  createTerminalManager: TerminalManagerFactory = defaultFactory,
): Promise<ToolResult> {
  const { settings } = await resolver.resolve();

  // Bypass the `@jupyterlab/services` check for terminal availability.
  // In our environment, `PageConfig` is not populated with typical
  // Jupyter HTML page data, causing `isAvailable` to fail.
  PageConfig.setOption('terminalsAvailable', 'true');

  const terminalManager = createTerminalManager(settings);
  let session: Terminal.ITerminalConnection;
  try {
    session = await terminalManager.startNew();
  } catch (err) {
    const prefix = `Failed to start terminal session for command "${params.command}"`;
    throw new Error(
      `${prefix}: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  const outputs: string[] = [];

  const startMarker = randomUUID();
  const endMarker = randomUUID();
  const start1 = startMarker.slice(0, 18);
  const start2 = startMarker.slice(18);
  const end1 = endMarker.slice(0, 18);
  const end2 = endMarker.slice(18);

  const donePromise = new Promise<void>((resolve, reject) => {
    const handler = (
      _sender: Terminal.ITerminalConnection,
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

    const timeoutId = setTimeout(() => {
      cleanup();
      reject(
        new Error(
          `Command timed out after ${TIMEOUT_MS.toString()}ms`,
        ),
      );
    }, TIMEOUT_MS);

    function cleanup() {
      session.messageReceived.disconnect(handler);
      clearTimeout(timeoutId);
    }

    session.messageReceived.connect(handler);
  });

  // Split markers into two halves in the echo command to prevent
  // false matches from the echo command itself appearing in output.
  session.send({
    type: 'stdin',
    content: [
      `echo "${start1}""${start2}" ; (${params.command}) ; echo "${end1}""${end2}"\n`,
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
    // Fallback: strip everything after the end marker
    cleanedOutput = fullOutput.split(endMarker)[0];
  }

  // Strip ANSI escape codes
  const noAnsiOutput = cleanedOutput.replace(ANSI_REGEX, '').trim();

  return {
    content: [{ type: 'text', text: noAnsiOutput }],
  };
}
