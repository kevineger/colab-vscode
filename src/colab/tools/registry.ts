/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { Jupyter } from '@vscode/jupyter-extension';
import vscode from 'vscode';
import { GoogleAuthProvider } from '../../auth/auth-provider';
import { REQUIRED_SCOPES } from '../../auth/scopes';
import { ExecuteNotebookTool } from './execute-notebook';

/**
 * Registers the Colab language model tools and the MCP server provider.
 *
 * The execute-notebook tool is registered as a VS Code LanguageModelTool
 * because it requires direct access to the VS Code notebook editor and
 * Jupyter kernel APIs. All other tools are served via a standalone MCP server
 * whose lifecycle is managed through the MCP server definition provider.
 *
 * @param context - The extension context.
 * @param jupyter - The Jupyter extension API.
 * @returns A disposable that removes all registrations when disposed.
 */
export function registerLanguageModelTools(
  context: vscode.ExtensionContext,
  jupyter: Jupyter,
): vscode.Disposable {
  const disposables: vscode.Disposable[] = [];

  disposables.push(
    vscode.lm.registerTool(
      'colab_execute_notebook',
      new ExecuteNotebookTool(vscode, jupyter),
    ),
  );

  const changeEmitter = new vscode.EventEmitter<void>();
  disposables.push(changeEmitter);

  disposables.push(
    vscode.lm.registerMcpServerDefinitionProvider('colabMcp', {
      onDidChangeMcpServerDefinitions: changeEmitter.event,
      provideMcpServerDefinitions: () => [
        new vscode.McpStdioServerDefinition(
          'Google Colab',
          'node',
          [context.asAbsolutePath('out/mcp-server.js')],
          {},
        ),
      ],
      resolveMcpServerDefinition: async (
        server: vscode.McpServerDefinition,
      ) => {
        const session = await GoogleAuthProvider.getOrCreateSession(
          vscode,
          REQUIRED_SCOPES,
        );
        if (server instanceof vscode.McpStdioServerDefinition) {
          server.env = { COLAB_ACCESS_TOKEN: session.accessToken };
        }
        return server;
      },
    }),
  );

  return vscode.Disposable.from(...disposables);
}
