# Async Subagent Design Specification

## Overview

This document specifies the design for the "Async Heavy-Compute Subagent" (Agent-in-a-Box). It turns Colab from a sequential tool execution environment into a host for autonomous, long-running subagents by exposing Colab capabilities through a unified Model Context Protocol (MCP) server.

## Architecture

### 1. Tool Logic Extraction

Currently, Colab tools exist in `src/colab/tools/` and are tightly coupled to the VS Code `LanguageModelTool` API.

- We will extract the core business logic (e.g., executing commands, reading/writing files) into pure functions or classes within `src/colab/operations/`.
- These operations will have absolutely no dependencies on the `vscode` module, allowing them to be run in a standalone Node.js environment.
- The `AssignmentManager`, `ColabClient`, and `ProxiedJupyterClient` from `src/` will be utilized directly by the new server logic.

### 2. The Universal MCP Server (`async-subagent/`)

A new npm package located at the repository root in `async-subagent/`.

- **Dependencies**: It will use `@modelcontextprotocol/sdk` and import the pure operations from `src/colab/operations/`.
- **Authentication**: When run via CLI (e.g., `npx`), it will authenticate using Google Application Default Credentials (ADC).
- **Exposed Tools**: It will expose standard MCP tools such as `colab_write_file`, `colab_tty`, and `colab_read_file`.

### 3. VS Code Extension Integration

The VS Code extension will run the same core tool logic **in-process**, naturally sharing state.

- **State Management**: Because it runs in-process, it has direct access to the existing `AssignmentManager`, `GoogleAuthProvider`, and token refreshers, completely avoiding the need to pass tokens across processes.
- **Dynamic Tools**: The extension will either instantiate the MCP server over an in-memory transport to dynamically register the tools, or simply adapt the pure functions from `src/colab/operations/` into `vscode.LanguageModelTool` instances.
- **Progress Tracking**: VS Code will handle native UX (e.g., `vscode.window.withProgress`) by periodically polling `/content/status.jsonl` if it detects a long-running subagent deployment.

### 4. Universal Agent Skill

A markdown file (`colab-async-subagent.md`) will be created to serve as the agent skill definition.

- It will instruct LLM agents to detect long-running/heavy-compute tasks (>5 minutes).
- Instead of executing synchronously, it will instruct the agent to generate a Python script (`subagent.py`), upload it via `colab_write_file`, and run it asynchronously via `colab_tty` with `nohup`.
- It will mandate that the subagent writes JSON-formatted status updates to `/content/status.jsonl`.

## Data Flow

1. **VS Code/CLI Agent** invokes `colab_write_file` (via MCP or native wrapped MCP).
2. **MCP Server** receives the request and translates it to an operation in `src/colab/operations/`.
3. **Core Logic** uses `ColabClient` and Jupyter APIs to write the file to the remote Colab VM.
4. **Agent** invokes `colab_tty` to execute the script in a detached process.
5. **Human** can periodically request status; agent calls `colab_read_file` to tail the status JSON.

## Open Questions & Future Considerations

- Managing strict idle and maximum runtime limits for Colab VMs is left to the subagent scripts (checkpointing).
- Keeping the server alive currently has no dedicated state in the MCP server; we assume the active connection keeps it reasonably fresh or the user refreshes it manually.
