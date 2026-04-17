/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { expect } from 'chai';
import { registerMcpApp } from '../mcp-app/server/register';
import { ADCTokenProvider } from './auth';
import { ConnectionResolver } from './connection';
import { handleAssignServer } from './tools/assign-server';
import { handleExecuteHeadless } from './tools/execute-headless';
import { handleListDirectory } from './tools/list-directory';
import { handleReadFile } from './tools/read-file';
import { handleServerStatus } from './tools/server-status';
import { handleTerminalExecution } from './tools/terminal-execution';
import { handleUnassignServer } from './tools/unassign-server';
import { handleWriteFile } from './tools/write-file';

describe('MCP Server module surface', () => {
  it('exports all tool handlers as functions', () => {
    expect(handleServerStatus).to.be.a('function');
    expect(handleReadFile).to.be.a('function');
    expect(handleListDirectory).to.be.a('function');
    expect(handleAssignServer).to.be.a('function');
    expect(handleUnassignServer).to.be.a('function');
    expect(handleWriteFile).to.be.a('function');
    expect(handleExecuteHeadless).to.be.a('function');
    expect(handleTerminalExecution).to.be.a('function');
  });

  it('exports infrastructure classes', () => {
    expect(ADCTokenProvider).to.be.a('function');
    expect(ConnectionResolver).to.be.a('function');
  });

  it('exports MCP App registration function', () => {
    expect(registerMcpApp).to.be.a('function');
  });
});
