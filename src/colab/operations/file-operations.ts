/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { JupyterConnectionManager } from '../../jupyter/contents/sessions';

/**
 * Reads a file or notebook from the specified Jupyter server endpoint.
 *
 * @param jupyterConnections - The Jupyter connection manager used to get the
 * contents API.
 * @param endpoint - The endpoint of the Jupyter server.
 * @param path - The file path to read.
 * @returns A promise that resolves to the file's content as a string.
 * @throws If the path does not point to a file or notebook.
 */
export async function readFileOperation(
  jupyterConnections: JupyterConnectionManager,
  endpoint: string,
  path: string,
): Promise<string> {
  const contentsApi = await jupyterConnections.getOrCreate(endpoint);
  const content = await contentsApi.get({ path, content: 1 });

  if (content.type !== 'file' && content.type !== 'notebook') {
    throw new Error(`Path '${path}' is not a file (type: ${content.type})`);
  }

  return content.content as string;
}

/**
 * Writes content to a file on the specified Jupyter server endpoint.
 *
 * @param jupyterConnections - The Jupyter connection manager used to get the
 * contents API.
 * @param endpoint - The endpoint of the Jupyter server.
 * @param path - The file path to write.
 * @param content - The content to write to the file.
 * @returns A promise that resolves when the file is successfully written.
 */
export async function writeFileOperation(
  jupyterConnections: JupyterConnectionManager,
  endpoint: string,
  path: string,
  content: string,
): Promise<void> {
  const contentsApi = await jupyterConnections.getOrCreate(endpoint);
  await contentsApi.save({
    path,
    model: {
      type: 'file',
      format: 'text',
      content: content,
    },
  });
}
