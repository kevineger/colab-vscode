/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  Contents,
  ContentsManager,
  ServerConnection,
} from '@jupyterlab/services';
import { ConnectionResolver } from '../connection';
import { ToolResult } from './server-status';

/**
 * A factory that creates a contents manager from server connection settings.
 *
 * Used for dependency injection so tests can provide stubs without
 * instantiating a real {@link ContentsManager}.
 */
export type ContentsManagerFactory = (
  settings: ServerConnection.ISettings,
) => Pick<Contents.IManager, 'save'>;

/**
 * The default factory that creates a real {@link ContentsManager}.
 *
 * @param settings - Jupyter server connection settings.
 * @returns A {@link ContentsManager} bound to the given settings.
 */
const defaultFactory: ContentsManagerFactory = (settings) =>
  new ContentsManager({ serverSettings: settings });

/**
 * Writes a file to the connected Colab runtime.
 *
 * Resolves the active Colab connection, then saves the given content
 * to the specified path via the Jupyter Contents API.
 *
 * @param params - The tool parameters containing `path` and `content`.
 * @param resolver - Resolves the active Colab runtime connection.
 * @param createContentsManager - Optional factory for creating a contents
 * manager. Defaults to creating a real {@link ContentsManager}.
 * @returns A {@link ToolResult} confirming the file was written.
 */
export async function handleWriteFile(
  params: { path: string; content: string },
  resolver: ConnectionResolver,
  createContentsManager: ContentsManagerFactory = defaultFactory,
): Promise<ToolResult> {
  const { settings } = await resolver.resolve();
  const contentsManager = createContentsManager(settings);

  await contentsManager.save(params.path, {
    content: params.content,
    type: 'file',
    format: 'text',
  });

  return {
    content: [
      { type: 'text', text: `Successfully wrote file: ${params.path}` },
    ],
  };
}
