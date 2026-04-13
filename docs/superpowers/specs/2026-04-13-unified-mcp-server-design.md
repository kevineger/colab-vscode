# Unified Colab MCP Server

## Context

Three project proposals — Visual Companion (port-forwarded UIs), Interactive Scratchpad (REPL-to-artifact), and Async Heavy-Compute Subagent — all converge on the same foundational architecture: a standalone MCP server exposing Colab runtime tools. The differences between the proposals are in Agent Skills (LLM instructions) and UX hooks, not in the underlying tool infrastructure.

The existing `keger/lm-tools` branch has a proof-of-concept implementation of 9 VS Code `LanguageModelTool` classes that interact with Colab runtimes. These tools are tightly coupled to VS Code's `vscode.lm.registerTool` API and cannot be used outside VS Code.

This spec describes extracting 8 of those 9 tools into a standalone MCP server that works everywhere — VS Code, Claude Desktop, OpenCode, Cursor, and any MCP-compatible client — while keeping the one genuinely VS Code-specific tool (`ExecuteNotebookTool`) as a native extension tool.

## Goals

- **Universal access**: Colab runtime tools work outside VS Code via a standard MCP server.
- **No logic duplication**: The MCP server reuses `ColabClient`, middleware, fetch-utils, API schemas, and logging directly from the existing codebase.
- **VS Code parity**: VS Code users get the same 8 tools via the extension's `McpServerDefinitionProvider`, plus the VS Code-only `ExecuteNotebookTool`.
- **Standalone publishing**: The MCP server ships as `@googlecolab/mcp` on npm, runnable via `npx`.

## Non-Goals

- A `colab_save_artifact` tool (notebook synthesis). An LLM can compose `colab_write_file` with `.ipynb` JSON content. Add later if needed.
- Persistent kernel sessions across tool calls. Each `execute_headless` call starts and shuts down its own session. Additive change later if scratchpad use case demands it.
- VS Code UX enhancements (webview panels for proxy URLs, progress bars for subagent polling). Those are future work on top of this foundation.

## Architecture

### Package Structure

```
src/
  mcp/                          # Standalone MCP server (no vscode dependency)
    server.ts                   # Entry point: creates MCP server, registers tools, resolves auth
    auth.ts                     # Token provider: env var > ADC fallback
    tools/                      # Tool handler functions
      assign-server.ts
      unassign-server.ts
      server-status.ts
      execute-headless.ts
      terminal-execution.ts
      read-file.ts
      write-file.ts
      list-directory.ts
    connection.ts               # Resolves active assignment into ServerConnection.ISettings

  colab/
    tools/                      # VS Code-only tools (slimmed from the PoC)
      execute-notebook.ts       # Kept: requires vscode.window.activeNotebookEditor
      base.ts                   # Kept: base class for VS Code LanguageModelTools
      registry.ts               # Rewritten: registers only ExecuteNotebookTool + MCP provider

  extension.ts                  # Updated: wires MCP server provider + VS Code-only tool
```

### Dependency Graph

```
src/mcp/ ──imports──> src/colab/client.ts (ColabClient)
                      src/colab/api.ts (schemas, types)
                      src/colab/headers.ts
                      src/colab/errors.ts
                      src/common/middleware.ts
                      src/common/fetch-utils.ts
                      src/common/logging/
                      @jupyterlab/services
                      @modelcontextprotocol/sdk
                      google-auth-library

src/mcp/ ──does NOT import──> vscode (any module)
                               src/jupyter/assignments.ts
                               src/colab/tools/ (VS Code tool classes)
```

All imported modules (`ColabClient`, middleware, fetch-utils, logging) are pure Node.js with zero `vscode` dependencies. Verified by code inspection.

## MCP Tool Surface

| Tool Name                  | Description                       | Inputs                                                     | Read-Only | Destructive |
| -------------------------- | --------------------------------- | ---------------------------------------------------------- | --------- | ----------- |
| `colab_assign_server`      | Provision a Colab VM              | `variant?`, `accelerator?`, `shape?`, `version?`, `alias?` | No        | No          |
| `colab_unassign_server`    | Terminate a Colab VM              | `endpoint`                                                 | No        | Yes         |
| `colab_server_status`      | Get runtime status and quota      | _(none)_                                                   | Yes       | No          |
| `colab_execute_headless`   | Run Python in a background kernel | `code`                                                     | No        | No          |
| `colab_terminal_execution` | Run a bash command on the VM      | `command`                                                  | No        | No          |
| `colab_read_file`          | Read a file from the VM           | `path`                                                     | Yes       | No          |
| `colab_write_file`         | Write a file to the VM            | `path`, `content`                                          | No        | Yes         |
| `colab_list_directory`     | List directory contents on the VM | `path`                                                     | Yes       | No          |

Tool annotations follow the MCP spec: `readOnlyHint`, `destructiveHint`, and `title` are set per tool.

## Authentication

### Path 1: VS Code Extension (Injected Token)

The extension spawns the bundled MCP server as a stdio child process via `McpStdioServerDefinition`. In `resolveMcpServerDefinition`, it calls `vscode.authentication.getSession('google')` and passes the access token as `COLAB_ACCESS_TOKEN` in the `env` property of the server definition. This is the standard stdio transport convention (no HTTP headers for stdio).

For token refresh on long sessions, the extension restarts the MCP server process when the session refreshes. Sufficient for a PoC; a notification-based refresh is a future enhancement.

### Path 2: Standalone CLI (Application Default Credentials)

When launched via `npx @googlecolab/mcp`, the server checks for `COLAB_ACCESS_TOKEN` first. If absent, it uses `google-auth-library`'s `GoogleAuth` class to pick up ADC from `~/.config/gcloud/application_default_credentials.json`. No client ID or secret ships with the package. Users run `gcloud auth application-default login` once.

### Server Configuration

`ColabClient.create()` requires `colabDomain` and `colabGapiDomain` URLs. The MCP server reads these from environment variables with production defaults:

- `COLAB_DOMAIN` (default: `https://colab.research.google.com`)
- `COLAB_GAPI_DOMAIN` (default: `https://colab.research.google.com`)

The VS Code extension passes these via the `env` property alongside `COLAB_ACCESS_TOKEN`. This also enables local development against staging backends.

### ColabClient Reuse

The MCP server instantiates `ColabClient.create()` directly, passing its own `getAccessToken` lambda:

```typescript
const client = ColabClient.create(
  colabDomain,
  colabGapiDomain,
  { appName: "colab-mcp", extensionVersion: version },
  () => tokenProvider.getAccessToken(),
  undefined,
);
```

## Connection Management

Tools that need a Jupyter connection (execute-headless, terminal, read/write/list) follow this flow:

1. Call `ColabClient.listAssignments()` to find the active runtime.
2. If none: return an error ("No active runtime. Use `colab_assign_server` first.").
3. Call `ColabClient.refreshConnection(endpoint)` to get the proxy URL and runtime proxy token.
4. Build `ServerConnection.ISettings` from the proxy info.
5. Execute the tool operation via `@jupyterlab/services`.

This is stateless per-request. No persistent state machine like `AssignmentManager`. The MCP `colab_assign_server` tool calls `ColabClient.assign()` directly (the PoC used `AssignmentManager.assignServer()`, which wraps the same call with VS Code state management and eventing that the MCP server does not need).

## VS Code Extension Integration

### MCP Server Provider

```typescript
vscode.lm.registerMcpServerDefinitionProvider("colabMcp", {
  onDidChangeMcpServerDefinitions: changeEmitter.event,
  provideMcpServerDefinitions: async () => [
    new vscode.McpStdioServerDefinition({
      label: "Google Colab",
      command: "node",
      args: [context.asAbsolutePath("out/mcp-server.js")],
      env: {},
    }),
  ],
  resolveMcpServerDefinition: async (server) => {
    const session = await authProvider.getOrCreateSession();
    server.env = { COLAB_ACCESS_TOKEN: session.accessToken };
    return server;
  },
});
```

### Native Tool: ExecuteNotebookTool

Kept as-is. Requires `vscode.window.activeNotebookEditor` and the Jupyter extension's kernel API. Registered via `vscode.lm.registerTool`. Declared in `package.json` under `languageModelTools`.

### Cleanup

- Delete the 8 PoC tool classes that moved to MCP and their unit tests.
- Slim `registry.ts` to only register `ExecuteNotebookTool` and the MCP server provider.
- Remove the 8 `languageModelTools` entries from `package.json`.
- Add `mcpServerDefinitionProviders` to `package.json`.

### package.json Changes

```diff
- "languageModelTools": [ /* 9 tools */ ]
+ "languageModelTools": [
+   { "name": "colab_execute_notebook", ... }
+ ],
+ "mcpServerDefinitionProviders": [
+   { "id": "colabMcp", "label": "Google Colab" }
+ ]
```

## Build & Bundling

### Esbuild Entry Points

| Entry                | Input               | Output              | Externals |
| -------------------- | ------------------- | ------------------- | --------- |
| Extension (existing) | `src/extension.ts`  | `out/extension.js`  | `vscode`  |
| MCP server (new)     | `src/mcp/server.ts` | `out/mcp-server.js` | _(none)_  |

Both built by `npm run build:extension`. The MCP server bundle is fully self-contained — all dependencies inlined. The `vscode` guard is enforced by the esbuild bundle (if MCP code imports `vscode`, the bundle fails at runtime) and by unit tests (which run without `vscode`).

### VS Code Packaging

`out/mcp-server.js` ships inside the `.vsix` alongside `out/extension.js`. No changes needed to `.vscodeignore`.

### npm Publishing

A `package.mcp.json` defines the npm package:

```json
{
  "name": "@googlecolab/mcp",
  "version": "0.7.5",
  "bin": { "colab-mcp": "./mcp-server.js" },
  "files": ["mcp-server.js"]
}
```

CI step: copy `out/mcp-server.js` + `package.mcp.json` to a staging directory, `npm publish`. Version stays in sync with the extension.

## Testing

### MCP Server Unit Tests

Each tool handler gets a `*.unit.test.ts` under `src/mcp/tools/`. Tests follow existing patterns (Mocha + Chai + Sinon). No VS Code stub needed — the code is pure Node.js.

Mocked:

- `ColabClient` — stub API methods.
- `@jupyterlab/services` — stub kernel, terminal, contents managers.
- Token provider — stub `getAccessToken()`.

Tested per tool:

- Happy path: correct inputs produce correct MCP content response.
- Error path: no active runtime yields a meaningful error.
- Edge cases: kernel errors, terminal timeouts, reading a directory path as a file.

### MCP Server Integration Test

One integration test that starts the MCP server process over stdio, sends JSON-RPC `tools/list` and `tools/call` messages, and verifies correct protocol responses. Uses mocked auth (no real Colab backend).

### VS Code Extension Tests

- `ExecuteNotebookTool` keeps its existing unit test.
- `McpServerDefinitionProvider` registration gets a test verifying token injection.
- Existing tests for `ColabClient`, middleware, etc. are unaffected.

### Hygiene

All new code runs through:

- `npm run lint`
- `npm run format`
- `npm run typecheck`
- `npm run test:unit`

## Dependencies

### New (added to package.json)

| Package                     | Purpose                                          |
| --------------------------- | ------------------------------------------------ |
| `@modelcontextprotocol/sdk` | TypeScript MCP SDK for building the stdio server |

### Existing (already in dependencies, reused)

`@jupyterlab/services`, `google-auth-library`, `node-fetch`, `zod`, `uuid`

## Trade-offs

| Decision                             | Trade-off                                                                                                            |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------- |
| MCP-first for 8 tools                | Slight IPC overhead for VS Code users (stdio child process). Acceptable for a tool protocol.                         |
| Keep `ExecuteNotebookTool` as native | Two tool registration mechanisms in the extension (MCP + LanguageModelTool). Only for 1 tool, so minimal complexity. |
| Stateless connection per request     | Extra `refreshConnection` call per tool invocation. Correct and simple. Caching is an additive optimization.         |
| ADC-only for standalone auth         | Users must have `gcloud` installed. Standard for Google Cloud developer tools.                                       |
| No `colab_save_artifact`             | LLMs can write `.ipynb` JSON via `colab_write_file`. Add dedicated tool later if LLMs struggle.                      |
