/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { KernelMessage } from '@jupyterlab/services';
import { ConnectionResolver } from '../connection';
import {
  SessionManagerFactory,
  defaultSessionManagerFactory,
} from '../factories';
import { ToolResult } from './server-status';

/**
 * Executes Python code headlessly on a Colab runtime.
 *
 * Resolves the active Colab connection, starts a new Jupyter session,
 * executes the given code, collects output from the IOPub channel,
 * and shuts down the session when complete.
 *
 * IOPub message types handled:
 * - `stream` — stdout/stderr text
 * - `execute_result` / `display_data` — `text/plain` output
 * - `error` — formatted error with traceback
 *
 * @param params - The tool parameters containing a `code` property.
 * @param resolver - Resolves the active Colab runtime connection.
 * @param createSessionManager - Optional factory for creating a session
 * manager. Defaults to creating a real {@link SessionManager}.
 * @returns A {@link ToolResult} containing the collected execution output.
 * @throws Error if no active Colab runtime is found.
 * @throws Error if the kernel fails to start.
 */
export async function handleExecuteHeadless(
  params: { code: string },
  resolver: ConnectionResolver,
  createSessionManager: SessionManagerFactory = defaultSessionManagerFactory,
): Promise<ToolResult> {
  const { settings } = await resolver.resolve();
  const sessionManager = createSessionManager(settings);

  const session = await sessionManager.startNew({
    name: 'Agent Execution',
    path: `agent_${Date.now().toString()}.ipynb`,
    type: 'notebook',
    kernel: { name: 'python3' },
  });

  const kernel = session.kernel;
  if (!kernel) {
    throw new Error('Failed to start kernel.');
  }

  const outputs: string[] = [];
  const future = kernel.requestExecute({ code: params.code });

  future.onIOPub = (msg: KernelMessage.IIOPubMessage) => {
    if (KernelMessage.isStreamMsg(msg)) {
      outputs.push(msg.content.text);
    } else if (
      KernelMessage.isExecuteResultMsg(msg) ||
      KernelMessage.isDisplayDataMsg(msg)
    ) {
      const data = msg.content.data as Record<string, unknown>;
      const text = data['text/plain'];
      if (typeof text === 'string') {
        outputs.push(text);
      }
    } else if (KernelMessage.isErrorMsg(msg)) {
      const content = msg.content;
      outputs.push(
        `${content.ename}: ${content.evalue}\n${content.traceback.join('\n')}`,
      );
    }
  };

  await future.done;
  await session.shutdown();

  return {
    content: [{ type: 'text', text: outputs.join('\n') }],
  };
}
