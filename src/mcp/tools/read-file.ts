/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { ConnectionResolver } from '../connection';
import {
  ContentsManagerFactory,
  defaultContentsManagerFactory,
} from '../factories';
import { ToolResult } from './server-status';

/**
 * Reads a file from the connected Colab runtime.
 *
 * Resolves the active Colab connection, fetches the file at the given
 * path via the Jupyter Contents API, and returns its content as text.
 * Notebooks are serialized as JSON.
 *
 * @param params - The tool parameters containing a `path` property.
 * @param resolver - Resolves the active Colab runtime connection.
 * @param createContentsManager - Optional factory for creating a contents
 * manager. Defaults to creating a real {@link ContentsManager}.
 * @returns A {@link ToolResult} containing the file content as text.
 * @throws Error if the path points to something that is not a file
 * or notebook (message: "not a file").
 */
export async function handleReadFile(
  params: { path: string },
  resolver: ConnectionResolver,
  createContentsManager: ContentsManagerFactory = defaultContentsManagerFactory,
): Promise<ToolResult> {
  const { settings } = await resolver.resolve();
  const contentsManager = createContentsManager(settings);

  const model = await contentsManager.get(params.path, { content: true });

  if (model.type !== 'file' && model.type !== 'notebook') {
    throw new Error(`"${params.path}" is not a file`);
  }

  const text =
    model.type === 'notebook'
      ? JSON.stringify(model.content, null, 2)
      : String(model.content);

  return {
    content: [{ type: 'text', text }],
  };
}
