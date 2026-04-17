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
  createContentsManager: ContentsManagerFactory = defaultContentsManagerFactory,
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
