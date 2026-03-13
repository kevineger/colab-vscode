/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { Jupyter } from '@vscode/jupyter-extension';
import vscode from 'vscode';
import { AssignmentManager } from '../../jupyter/assignments';
import { JupyterConnectionManager } from '../../jupyter/contents/sessions';
import { ColabClient } from '../client';
import { AssignServerTool as AssignServerTool } from './assign-runtime';
import { ExecuteHeadlessTool } from './execute-headless';
import { ExecuteNotebookTool } from './execute-notebook';
import { ListDirectoryTool } from './list-directory';
import { ReadFileTool } from './read-file';
import { StatusTool } from './status';
import { TtyTool } from './tty';
import { UnassignRuntimeTool as UnassignServerTool } from './unassign-runtime';
import { WriteFileTool } from './write-file';

/**
 * Registers all Colab language model tools.
 *
 * @param _context - The extension context.
 * @param colabClient - The Colab client.
 * @param assignmentManager - The assignment manager.
 * @param jupyterConnections - The Jupyter connection manager.
 * @param jupyter - The Jupyter extension API.
 * @returns A disposable that removes all tool registrations when disposed.
 */
export function registerLanguageModelTools(
  _context: vscode.ExtensionContext,
  colabClient: ColabClient,
  assignmentManager: AssignmentManager,
  jupyterConnections: JupyterConnectionManager,
  jupyter: Jupyter,
): vscode.Disposable {
  const disposables: vscode.Disposable[] = [];

  disposables.push(
    vscode.lm.registerTool(
      'colab_assign_server',
      new AssignServerTool(vscode, assignmentManager),
    ),
  );
  disposables.push(
    vscode.lm.registerTool(
      'colab_unassign_server',
      new UnassignServerTool(vscode, assignmentManager),
    ),
  );
  disposables.push(
    vscode.lm.registerTool(
      'colab_server_status',
      new StatusTool(vscode, colabClient, assignmentManager),
    ),
  );
  disposables.push(
    vscode.lm.registerTool(
      'colab_execute_headless',
      new ExecuteHeadlessTool(vscode, assignmentManager),
    ),
  );
  disposables.push(
    vscode.lm.registerTool(
      'colab_execute_notebook',
      new ExecuteNotebookTool(vscode, jupyter),
    ),
  );
  disposables.push(
    vscode.lm.registerTool(
      'colab_terminal_execution',
      new TtyTool(vscode, assignmentManager),
    ),
  );
  disposables.push(
    vscode.lm.registerTool(
      'colab_read_file',
      new ReadFileTool(vscode, assignmentManager, jupyterConnections),
    ),
  );
  disposables.push(
    vscode.lm.registerTool(
      'colab_write_file',
      new WriteFileTool(vscode, assignmentManager, jupyterConnections),
    ),
  );
  disposables.push(
    vscode.lm.registerTool(
      'colab_list_directory',
      new ListDirectoryTool(vscode, assignmentManager, jupyterConnections),
    ),
  );

  return vscode.Disposable.from(...disposables);
}
