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
) => Pick<Contents.IManager, 'get'>;

/**
 * The default factory that creates a real {@link ContentsManager}.
 *
 * @param settings - Jupyter server connection settings.
 * @returns A {@link ContentsManager} bound to the given settings.
 */
const defaultFactory: ContentsManagerFactory = (settings) =>
  new ContentsManager({ serverSettings: settings });

/**
 * Lists the contents of a directory on the connected Colab runtime.
 *
 * Resolves the active Colab connection, fetches the directory listing
 * at the given path via the Jupyter Contents API, and returns the
 * entries as a JSON array with `name`, `type`, `size`, and
 * `lastModified` fields.
 *
 * @param params - The tool parameters containing a `path` property.
 * @param resolver - Resolves the active Colab runtime connection.
 * @param createContentsManager - Optional factory for creating a contents
 * manager. Defaults to creating a real {@link ContentsManager}.
 * @returns A {@link ToolResult} containing the directory entries as JSON.
 * @throws Error if the path does not point to a directory
 * (message: "not a directory").
 */
export async function handleListDirectory(
  params: { path: string },
  resolver: ConnectionResolver,
  createContentsManager: ContentsManagerFactory = defaultFactory,
): Promise<ToolResult> {
  const { settings } = await resolver.resolve();
  const contentsManager = createContentsManager(settings);

  const model = await contentsManager.get(params.path, { content: true });

  if (model.type !== 'directory') {
    throw new Error(`"${params.path}" is not a directory`);
  }

  const entries = (model.content as Contents.IModel[]).map((entry) => ({
    name: entry.name,
    type: entry.type,
    size: entry.size,
    lastModified: entry.last_modified,
  }));

  return {
    content: [{ type: 'text', text: JSON.stringify(entries, null, 2) }],
  };
}
