# Unified Colab MCP Server Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Extract 8 Colab runtime tools from VS Code `LanguageModelTool` classes into a standalone MCP server that works in any MCP-compatible client, while keeping the VS Code-only `ExecuteNotebookTool` as a native extension tool.

**Architecture:** A standalone stdio MCP server at `src/mcp/` reuses `ColabClient` and `@jupyterlab/services` directly. The VS Code extension spawns it via `McpServerDefinitionProvider` with an injected auth token. The server is also publishable to npm as `@googlecolab/mcp` for standalone CLI use via ADC.

**Tech Stack:** TypeScript (strict), `@modelcontextprotocol/sdk`, `@jupyterlab/services`, `google-auth-library`, `node-fetch`, `zod`, esbuild, Mocha/Chai/Sinon.

**Reference Spec:** `docs/superpowers/specs/2026-04-13-unified-mcp-server-design.md`

**Codebase conventions (MUST follow):**

- `typeof vscode` dependency injection — no direct `vscode` imports outside `src/extension.ts`
- `src/mcp/` has **zero** `vscode` dependencies at runtime
- kebab-case filenames
- No `as any` or `as unknown as T` casts
- Conventional Commits: `^(build|chore|ci|docs|feat|fix|perf|refactor|revert|style|test)(\([\w\-\.]+\))?: [^\n\r]{1,80}`
- Run `npm run lint`, `npm run format`, `npm run typecheck` before considering any task complete

---

## File Map

### New Files

| File                                            | Responsibility                                                                                  |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `src/mcp/auth.ts`                               | Token provider: reads `COLAB_ACCESS_TOKEN` env var, falls back to ADC via `google-auth-library` |
| `src/mcp/auth.unit.test.ts`                     | Tests for token provider                                                                        |
| `src/mcp/connection.ts`                         | Resolves active Colab assignment into `ServerConnection.ISettings` for `@jupyterlab/services`   |
| `src/mcp/connection.unit.test.ts`               | Tests for connection resolution                                                                 |
| `src/mcp/server.ts`                             | MCP server entry point: creates `McpServer`, registers all 8 tools, runs stdio transport        |
| `src/mcp/server.unit.test.ts`                   | Integration-style test: spawns server over stdio, sends JSON-RPC messages                       |
| `src/mcp/tools/assign-server.ts`                | `colab_assign_server` tool handler                                                              |
| `src/mcp/tools/assign-server.unit.test.ts`      | Tests for assign-server                                                                         |
| `src/mcp/tools/unassign-server.ts`              | `colab_unassign_server` tool handler                                                            |
| `src/mcp/tools/unassign-server.unit.test.ts`    | Tests for unassign-server                                                                       |
| `src/mcp/tools/server-status.ts`                | `colab_server_status` tool handler                                                              |
| `src/mcp/tools/server-status.unit.test.ts`      | Tests for server-status                                                                         |
| `src/mcp/tools/execute-headless.ts`             | `colab_execute_headless` tool handler                                                           |
| `src/mcp/tools/execute-headless.unit.test.ts`   | Tests for execute-headless                                                                      |
| `src/mcp/tools/terminal-execution.ts`           | `colab_terminal_execution` tool handler                                                         |
| `src/mcp/tools/terminal-execution.unit.test.ts` | Tests for terminal-execution                                                                    |
| `src/mcp/tools/read-file.ts`                    | `colab_read_file` tool handler                                                                  |
| `src/mcp/tools/read-file.unit.test.ts`          | Tests for read-file                                                                             |
| `src/mcp/tools/write-file.ts`                   | `colab_write_file` tool handler                                                                 |
| `src/mcp/tools/write-file.unit.test.ts`         | Tests for write-file                                                                            |
| `src/mcp/tools/list-directory.ts`               | `colab_list_directory` tool handler                                                             |
| `src/mcp/tools/list-directory.unit.test.ts`     | Tests for list-directory                                                                        |
| `package.mcp.json`                              | npm package definition for `@googlecolab/mcp`                                                   |

### Modified Files

| File                          | Change                                                                                                                                                                                |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `package.json`                | Add `@modelcontextprotocol/sdk` dependency; replace `languageModelTools` with single `colab_execute_notebook`; add `mcpServerDefinitionProviders`; add `build:mcp` convenience script |
| `esbuild.config.mts`          | Add second entry point `src/mcp/server.ts` → `out/mcp-server.js` with no externals                                                                                                    |
| `src/extension.ts`            | Replace `registerLanguageModelTools` call with MCP server provider registration + `ExecuteNotebookTool` only                                                                          |
| `src/colab/tools/registry.ts` | Rewrite to only register `ExecuteNotebookTool`                                                                                                                                        |

### Deleted Files

| File                                            | Reason              |
| ----------------------------------------------- | ------------------- |
| `src/colab/tools/assign-runtime.ts`             | Moved to MCP server |
| `src/colab/tools/assign-runtime.unit.test.ts`   | Moved to MCP server |
| `src/colab/tools/unassign-runtime.ts`           | Moved to MCP server |
| `src/colab/tools/unassign-runtime.unit.test.ts` | Moved to MCP server |
| `src/colab/tools/status.ts`                     | Moved to MCP server |
| `src/colab/tools/status.unit.test.ts`           | Moved to MCP server |
| `src/colab/tools/execute-headless.ts`           | Moved to MCP server |
| `src/colab/tools/execute-headless.unit.test.ts` | Moved to MCP server |
| `src/colab/tools/tty.ts`                        | Moved to MCP server |
| `src/colab/tools/tty.unit.test.ts`              | Moved to MCP server |
| `src/colab/tools/read-file.ts`                  | Moved to MCP server |
| `src/colab/tools/read-file.unit.test.ts`        | Moved to MCP server |
| `src/colab/tools/write-file.ts`                 | Moved to MCP server |
| `src/colab/tools/write-file.unit.test.ts`       | Moved to MCP server |
| `src/colab/tools/list-directory.ts`             | Moved to MCP server |
| `src/colab/tools/list-directory.unit.test.ts`   | Moved to MCP server |

---

## Task 1: Install MCP SDK and set up build infrastructure

**Files:**

- Modify: `package.json`
- Modify: `esbuild.config.mts`

- [ ] **Step 1: Install `@modelcontextprotocol/sdk`**

```bash
npm install @modelcontextprotocol/sdk
```

- [ ] **Step 2: Add MCP server entry point to esbuild config**

In `esbuild.config.mts`, add an `mcpServerOptions` constant after `extensionOptions` (line ~94):

```typescript
// Options specific to the MCP server build
const mcpServerOptions: esbuild.BuildOptions = {
  ...baseOptions,
  entryPoints: ["src/mcp/server.ts"],
  outfile: "out/mcp-server.js",
  external: [], // Fully self-contained, no externals.
  plugins: [buildReporter("MCP Server")],
  metafile: !isWatch,
};
```

Then update the `options` array in `main()` to include the MCP server build. Find the line (currently ~187):

```typescript
      : [extensionOptions];
```

Replace with:

```typescript
      : [extensionOptions, mcpServerOptions];
```

- [ ] **Step 3: Create minimal `src/mcp/server.ts` placeholder**

Create `src/mcp/server.ts` with a minimal entry point so the build can verify:

```typescript
/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Entry point for the standalone Colab MCP server.
 * This file is bundled into `out/mcp-server.js` and runs as a stdio process.
 */
async function main(): Promise<void> {
  // Placeholder — will be implemented in subsequent tasks.
  process.stderr.write("Colab MCP server starting...\n");
}

void main();
```

- [ ] **Step 4: Verify build succeeds**

```bash
npm run build:extension
```

Expected: Both `Extension` and `MCP Server` build successfully. `out/mcp-server.js` exists.

- [ ] **Step 5: Run hygiene checks**

```bash
npm run lint && npm run format && npm run typecheck
```

Expected: All pass.

- [ ] **Step 6: Commit**

```bash
git add package.json package-lock.json esbuild.config.mts src/mcp/server.ts
git commit -m "build: add MCP server entry point and esbuild config"
```

---

## Task 2: Implement the token provider (`src/mcp/auth.ts`)

**Files:**

- Create: `src/mcp/auth.ts`
- Create: `src/mcp/auth.unit.test.ts`

- [ ] **Step 1: Write the failing tests**

Create `src/mcp/auth.unit.test.ts`:

```typescript
/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { expect } from "chai";
import * as sinon from "sinon";
import { TokenProvider } from "./auth";

describe("TokenProvider", () => {
  afterEach(() => {
    sinon.restore();
  });

  describe("from environment variable", () => {
    it("returns the token from COLAB_ACCESS_TOKEN", async () => {
      const provider = new TokenProvider("test-token-123");
      const token = await provider.getAccessToken();
      expect(token).to.equal("test-token-123");
    });
  });

  describe("from ADC fallback", () => {
    it("throws a descriptive error when no token or ADC is available", async () => {
      const provider = new TokenProvider(undefined);
      // Override the internal ADC client to simulate failure.
      provider.setGoogleAuthForTesting({
        getAccessToken: sinon.stub().rejects(new Error("ADC not configured")),
      });
      try {
        await provider.getAccessToken();
        expect.fail("Should have thrown");
      } catch (e) {
        expect((e as Error).message).to.contain(
          "No authentication credentials found",
        );
      }
    });

    it("returns token from ADC when env var is not set", async () => {
      const provider = new TokenProvider(undefined);
      provider.setGoogleAuthForTesting({
        getAccessToken: sinon.stub().resolves("adc-token-456"),
      });
      const token = await provider.getAccessToken();
      expect(token).to.equal("adc-token-456");
    });
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
npm run test:unit -- --grep "TokenProvider"
```

Expected: FAIL — `Cannot find module './auth'`.

- [ ] **Step 3: Implement the token provider**

Create `src/mcp/auth.ts`:

```typescript
/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { GoogleAuth } from "google-auth-library";

const COLAB_SCOPES = [
  "https://www.googleapis.com/auth/userinfo.profile",
  "https://www.googleapis.com/auth/userinfo.email",
  "https://www.googleapis.com/auth/drive.colab",
];

/**
 * Interface for the subset of GoogleAuth used for ADC token retrieval.
 * Exists to enable dependency injection in tests.
 */
interface GoogleAuthClient {
  getAccessToken(): Promise<string>;
}

/**
 * Provides access tokens for authenticating with Google APIs.
 *
 * Checks for a pre-injected token (via `COLAB_ACCESS_TOKEN` env var) first.
 * Falls back to Application Default Credentials (ADC) when no token is
 * injected.
 */
export class TokenProvider {
  private googleAuth: GoogleAuthClient;

  /**
   * Creates a new TokenProvider.
   *
   * @param injectedToken - A pre-injected access token, typically from the
   *   VS Code extension via the `COLAB_ACCESS_TOKEN` environment variable.
   */
  constructor(private readonly injectedToken: string | undefined) {
    const auth = new GoogleAuth({ scopes: COLAB_SCOPES });
    this.googleAuth = {
      getAccessToken: async () => {
        const client = await auth.getClient();
        const tokenResponse = await client.getAccessToken();
        if (!tokenResponse.token) {
          throw new Error("ADC returned no token");
        }
        return tokenResponse.token;
      },
    };
  }

  /**
   * Returns an access token for Google API calls.
   *
   * @returns The access token string.
   * @throws Error if no credentials are available.
   */
  async getAccessToken(): Promise<string> {
    if (this.injectedToken) {
      return this.injectedToken;
    }

    try {
      return await this.googleAuth.getAccessToken();
    } catch (cause) {
      throw new Error(
        "No authentication credentials found. Set COLAB_ACCESS_TOKEN or run " +
          "`gcloud auth application-default login`.",
        { cause },
      );
    }
  }

  /**
   * Replaces the internal Google Auth client for testing purposes.
   *
   * @param client - A mock GoogleAuthClient implementation.
   */
  setGoogleAuthForTesting(client: GoogleAuthClient): void {
    this.googleAuth = client;
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
npm run test:unit -- --grep "TokenProvider"
```

Expected: 3 tests pass.

- [ ] **Step 5: Run hygiene checks**

```bash
npm run lint && npm run format && npm run typecheck
```

- [ ] **Step 6: Commit**

```bash
git add src/mcp/auth.ts src/mcp/auth.unit.test.ts
git commit -m "feat(mcp): add token provider with env var and ADC support"
```

---

## Task 3: Implement connection resolver (`src/mcp/connection.ts`)

**Files:**

- Create: `src/mcp/connection.ts`
- Create: `src/mcp/connection.unit.test.ts`

- [ ] **Step 1: Write the failing tests**

Create `src/mcp/connection.unit.test.ts`:

```typescript
/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { expect } from "chai";
import * as sinon from "sinon";
import { ColabClient } from "../colab/client";
import { Variant, Shape } from "../colab/api";
import { ConnectionResolver } from "./connection";

describe("ConnectionResolver", () => {
  let colabClientStub: sinon.SinonStubbedInstance<ColabClient>;
  let resolver: ConnectionResolver;

  beforeEach(() => {
    colabClientStub = sinon.createStubInstance(ColabClient);
    resolver = new ConnectionResolver(colabClientStub);
  });

  afterEach(() => {
    sinon.restore();
  });

  it("resolves the latest active assignment", async () => {
    colabClientStub.listAssignments.resolves([
      {
        endpoint: "abc123",
        accelerator: "T4",
        variant: Variant.GPU,
        machineShape: Shape.STANDARD,
      },
    ]);
    colabClientStub.refreshConnection.resolves({
      token: "proxy-token",
      url: "https://abc123-proxy.googleusercontent.com",
      tokenExpiresInSeconds: 3600,
    });

    const result = await resolver.resolve();

    expect(result.endpoint).to.equal("abc123");
    expect(result.settings.baseUrl).to.equal(
      "https://abc123-proxy.googleusercontent.com/",
    );
    expect(result.settings.token).to.equal("proxy-token");
    expect(colabClientStub.refreshConnection.calledWith("abc123")).to.be.true;
  });

  it("throws when no assignments exist", async () => {
    colabClientStub.listAssignments.resolves([]);

    try {
      await resolver.resolve();
      expect.fail("Should have thrown");
    } catch (e) {
      expect((e as Error).message).to.contain("No active Colab runtime");
    }
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
npm run test:unit -- --grep "ConnectionResolver"
```

Expected: FAIL — `Cannot find module './connection'`.

- [ ] **Step 3: Implement the connection resolver**

Create `src/mcp/connection.ts`:

```typescript
/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { ServerConnection } from "@jupyterlab/services";
import fetch from "node-fetch";
import { ColabClient } from "../colab/client";
import {
  COLAB_RUNTIME_PROXY_TOKEN_HEADER,
  COLAB_TUNNEL_HEADER,
} from "../colab/headers";

/**
 * The result of resolving a Colab runtime connection.
 */
export interface ResolvedConnection {
  /** The Colab endpoint identifier. */
  endpoint: string;
  /** Jupyter server connection settings for `@jupyterlab/services`. */
  settings: ServerConnection.ISettings;
}

/**
 * Resolves the user's active Colab assignment into Jupyter server connection
 * settings suitable for `@jupyterlab/services`.
 *
 * Stateless — each call queries the Colab API for the latest assignment and
 * refreshes the proxy token.
 */
export class ConnectionResolver {
  /**
   * Creates a new ConnectionResolver.
   *
   * @param colabClient - The Colab API client.
   */
  constructor(private readonly colabClient: ColabClient) {}

  /**
   * Resolves the first active assignment into connection settings.
   *
   * @returns The resolved connection with endpoint and Jupyter settings.
   * @throws Error if no active runtime is found.
   */
  async resolve(): Promise<ResolvedConnection> {
    const assignments = await this.colabClient.listAssignments();
    if (assignments.length === 0) {
      throw new Error(
        "No active Colab runtime found. Use colab_assign_server to provision one first.",
      );
    }

    const assignment = assignments[0];
    const proxy = await this.colabClient.refreshConnection(assignment.endpoint);

    const settings = ServerConnection.makeSettings({
      baseUrl: proxy.url.endsWith("/") ? proxy.url : `${proxy.url}/`,
      token: proxy.token,
      appendToken: false,
      // Pass node-fetch as the fetch implementation. The type mismatch
      // between node-fetch and the browser Fetch API is a known bridge
      // between these two external APIs.
      /* eslint-disable @typescript-eslint/no-unsafe-assignment */
      fetch: this.createAuthenticatedFetch(proxy.token) as never,
      /* eslint-enable @typescript-eslint/no-unsafe-assignment */
    });

    return { endpoint: assignment.endpoint, settings };
  }

  /**
   * Creates a fetch wrapper that injects the runtime proxy token header.
   */
  private createAuthenticatedFetch(proxyToken: string): typeof fetch {
    return (url, init) => {
      const headers = new // node-fetch Headers
      (init?.headers?.constructor ?? Object)() as Record<string, string>;

      // Copy existing headers.
      if (init?.headers) {
        const existing = init.headers as Record<string, string>;
        for (const [key, value] of Object.entries(existing)) {
          headers[key] = value;
        }
      }

      headers[COLAB_RUNTIME_PROXY_TOKEN_HEADER.key] = proxyToken;
      headers[COLAB_TUNNEL_HEADER.key] = COLAB_TUNNEL_HEADER.value;

      return fetch(url, { ...init, headers });
    };
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
npm run test:unit -- --grep "ConnectionResolver"
```

Expected: 2 tests pass.

- [ ] **Step 5: Run hygiene checks**

```bash
npm run lint && npm run format && npm run typecheck
```

- [ ] **Step 6: Commit**

```bash
git add src/mcp/connection.ts src/mcp/connection.unit.test.ts
git commit -m "feat(mcp): add connection resolver for Colab runtime assignments"
```

---

## Task 4: Implement read-only MCP tools (status, read-file, list-directory)

These three tools are read-only (`readOnlyHint: true`) and non-destructive. Grouping them because they follow the same pattern and are simpler.

**Files:**

- Create: `src/mcp/tools/server-status.ts`
- Create: `src/mcp/tools/server-status.unit.test.ts`
- Create: `src/mcp/tools/read-file.ts`
- Create: `src/mcp/tools/read-file.unit.test.ts`
- Create: `src/mcp/tools/list-directory.ts`
- Create: `src/mcp/tools/list-directory.unit.test.ts`

- [ ] **Step 1: Write failing test for server-status**

Create `src/mcp/tools/server-status.unit.test.ts`:

```typescript
/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { expect } from "chai";
import * as sinon from "sinon";
import { ColabClient } from "../../colab/client";
import { SubscriptionTier } from "../../colab/api";
import { handleServerStatus } from "./server-status";

describe("handleServerStatus", () => {
  let colabClientStub: sinon.SinonStubbedInstance<ColabClient>;

  beforeEach(() => {
    colabClientStub = sinon.createStubInstance(ColabClient);
  });

  afterEach(() => {
    sinon.restore();
  });

  it("returns status with active assignments", async () => {
    colabClientStub.getConsumptionUserInfo.resolves({
      subscriptionTier: SubscriptionTier.PRO,
      paidComputeUnitsBalance: 42.5,
      consumptionRateHourly: 1.2,
    });
    colabClientStub.listAssignments.resolves([
      {
        endpoint: "abc123",
        accelerator: "T4",
        variant: "GPU" as never,
        machineShape: "STANDARD" as never,
      },
    ]);

    const result = await handleServerStatus(colabClientStub);

    expect(result.content).to.have.lengthOf(1);
    expect(result.content[0].type).to.equal("text");
    const parsed = JSON.parse(result.content[0].text) as Record<
      string,
      unknown
    >;
    expect(parsed).to.have.property("subscriptionTier");
    expect(parsed).to.have.property("activeAssignments");
  });
});
```

- [ ] **Step 2: Write failing test for read-file**

Create `src/mcp/tools/read-file.unit.test.ts`:

```typescript
/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { expect } from "chai";
import * as sinon from "sinon";
import { Contents } from "@jupyterlab/services";
import { ConnectionResolver } from "../connection";
import { handleReadFile } from "./read-file";

describe("handleReadFile", () => {
  let resolverStub: sinon.SinonStubbedInstance<ConnectionResolver>;
  let contentsManagerStub: sinon.SinonStubbedInstance<Contents.ContentsManager>;

  beforeEach(() => {
    resolverStub = sinon.createStubInstance(ConnectionResolver);
    contentsManagerStub = sinon.createStubInstance(Contents.ContentsManager);
  });

  afterEach(() => {
    sinon.restore();
  });

  it("returns file content", async () => {
    resolverStub.resolve.resolves({
      endpoint: "abc123",
      settings: {} as never,
    });

    const result = await handleReadFile(
      { path: "test.py" },
      resolverStub,
      () => contentsManagerStub,
    );

    expect(result.content).to.have.lengthOf(1);
    expect(result.content[0].type).to.equal("text");
  });

  it("throws when path is a directory", async () => {
    resolverStub.resolve.resolves({
      endpoint: "abc123",
      settings: {} as never,
    });

    contentsManagerStub.get.resolves({
      type: "directory",
      content: [],
    } as never);

    try {
      await handleReadFile({ path: "some-dir" }, resolverStub, (settings) => {
        contentsManagerStub = sinon.createStubInstance(
          Contents.ContentsManager,
        );
        contentsManagerStub.get.resolves({
          type: "directory",
          content: [],
        } as never);
        return contentsManagerStub;
      });
      expect.fail("Should have thrown");
    } catch (e) {
      expect((e as Error).message).to.contain("not a file");
    }
  });
});
```

- [ ] **Step 3: Write failing test for list-directory**

Create `src/mcp/tools/list-directory.unit.test.ts`:

```typescript
/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { expect } from "chai";
import * as sinon from "sinon";
import { ConnectionResolver } from "../connection";
import { handleListDirectory } from "./list-directory";

describe("handleListDirectory", () => {
  let resolverStub: sinon.SinonStubbedInstance<ConnectionResolver>;

  beforeEach(() => {
    resolverStub = sinon.createStubInstance(ConnectionResolver);
  });

  afterEach(() => {
    sinon.restore();
  });

  it("returns directory entries as JSON", async () => {
    resolverStub.resolve.resolves({
      endpoint: "abc123",
      settings: {} as never,
    });

    const result = await handleListDirectory(
      { path: "/content" },
      resolverStub,
      () => ({
        get: sinon.stub().resolves({
          type: "directory",
          content: [
            {
              name: "file1.py",
              type: "file",
              size: 100,
              last_modified: "2026-01-01",
            },
            {
              name: "subdir",
              type: "directory",
              size: 0,
              last_modified: "2026-01-01",
            },
          ],
        }),
      }),
    );

    expect(result.content).to.have.lengthOf(1);
    expect(result.content[0].type).to.equal("text");
    const entries = JSON.parse(result.content[0].text) as unknown[];
    expect(entries).to.have.lengthOf(2);
  });
});
```

- [ ] **Step 4: Run tests to verify they fail**

```bash
npm run test:unit -- --grep "handleServerStatus|handleReadFile|handleListDirectory"
```

Expected: FAIL — modules not found.

- [ ] **Step 5: Implement server-status tool**

Create `src/mcp/tools/server-status.ts`:

```typescript
/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { ColabClient } from "../../colab/client";

/**
 * MCP tool result shape matching the MCP SDK's expected return format.
 */
interface ToolResult {
  content: Array<{ type: "text"; text: string }>;
}

/**
 * Handles the `colab_server_status` tool call.
 *
 * Retrieves the user's subscription tier, compute unit balance, consumption
 * rate, and active server assignments.
 *
 * @param colabClient - The Colab API client.
 * @returns The tool result containing JSON-formatted status info.
 */
export async function handleServerStatus(
  colabClient: ColabClient,
): Promise<ToolResult> {
  const [userInfo, assignments] = await Promise.all([
    colabClient.getConsumptionUserInfo(),
    colabClient.listAssignments(),
  ]);

  const result = {
    subscriptionTier: userInfo.subscriptionTier,
    paidComputeUnitsBalance: userInfo.paidComputeUnitsBalance,
    consumptionRateHourly: userInfo.consumptionRateHourly,
    activeAssignments: assignments.map((a) => ({
      endpoint: a.endpoint,
      accelerator: a.accelerator,
      variant: a.variant,
      machineShape: a.machineShape,
    })),
  };

  return {
    content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
  };
}
```

- [ ] **Step 6: Implement read-file tool**

Create `src/mcp/tools/read-file.ts`:

```typescript
/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { Contents, ServerConnection } from "@jupyterlab/services";
import { ConnectionResolver } from "../connection";

interface ReadFileParams {
  path: string;
}

interface ToolResult {
  content: Array<{ type: "text"; text: string }>;
}

/**
 * Factory type for creating a ContentsManager from server settings.
 * Exists to enable dependency injection in tests.
 */
export type ContentsManagerFactory = (
  settings: ServerConnection.ISettings,
) => Pick<Contents.ContentsManager, "get">;

/**
 * Default factory that creates a real ContentsManager.
 */
export const defaultContentsManagerFactory: ContentsManagerFactory = (
  settings,
) => new Contents.ContentsManager({ serverSettings: settings });

/**
 * Handles the `colab_read_file` tool call.
 *
 * @param params - The tool input parameters.
 * @param resolver - Resolves the active Colab assignment.
 * @param createContentsManager - Factory for the Jupyter contents manager.
 * @returns The tool result containing the file content.
 */
export async function handleReadFile(
  params: ReadFileParams,
  resolver: ConnectionResolver,
  createContentsManager: ContentsManagerFactory = defaultContentsManagerFactory,
): Promise<ToolResult> {
  const { settings } = await resolver.resolve();
  const contentsManager = createContentsManager(settings);
  const content = await contentsManager.get(params.path, { content: true });

  if (content.type !== "file" && content.type !== "notebook") {
    throw new Error(
      `Path '${params.path}' is not a file (type: ${content.type})`,
    );
  }

  return {
    content: [{ type: "text", text: content.content as string }],
  };
}
```

- [ ] **Step 7: Implement list-directory tool**

Create `src/mcp/tools/list-directory.ts`:

```typescript
/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { Contents, ServerConnection } from "@jupyterlab/services";
import { ConnectionResolver } from "../connection";

interface ListDirectoryParams {
  path: string;
}

interface ToolResult {
  content: Array<{ type: "text"; text: string }>;
}

/**
 * Factory type for creating a ContentsManager from server settings.
 */
export type ContentsManagerFactory = (
  settings: ServerConnection.ISettings,
) => Pick<Contents.ContentsManager, "get">;

/**
 * Default factory that creates a real ContentsManager.
 */
export const defaultContentsManagerFactory: ContentsManagerFactory = (
  settings,
) => new Contents.ContentsManager({ serverSettings: settings });

/**
 * Handles the `colab_list_directory` tool call.
 *
 * @param params - The tool input parameters.
 * @param resolver - Resolves the active Colab assignment.
 * @param createContentsManager - Factory for the Jupyter contents manager.
 * @returns The tool result containing JSON-formatted directory entries.
 */
export async function handleListDirectory(
  params: ListDirectoryParams,
  resolver: ConnectionResolver,
  createContentsManager: ContentsManagerFactory = defaultContentsManagerFactory,
): Promise<ToolResult> {
  const { settings } = await resolver.resolve();
  const contentsManager = createContentsManager(settings);
  const content = await contentsManager.get(params.path, { content: true });

  if (content.type !== "directory" || !Array.isArray(content.content)) {
    throw new Error(
      `Path '${params.path}' is not a directory (type: ${content.type})`,
    );
  }

  const entries = (
    content.content as Array<{
      name: string;
      type: string;
      size: number;
      last_modified: string;
    }>
  ).map((entry) => ({
    name: entry.name,
    type: entry.type,
    size: entry.size,
    lastModified: entry.last_modified,
  }));

  return {
    content: [{ type: "text", text: JSON.stringify(entries, null, 2) }],
  };
}
```

- [ ] **Step 8: Run tests to verify they pass**

```bash
npm run test:unit -- --grep "handleServerStatus|handleReadFile|handleListDirectory"
```

Expected: All tests pass.

- [ ] **Step 9: Run hygiene checks**

```bash
npm run lint && npm run format && npm run typecheck
```

- [ ] **Step 10: Commit**

```bash
git add src/mcp/tools/
git commit -m "feat(mcp): add read-only tools (server-status, read-file, list-directory)"
```

---

## Task 5: Implement write tools (write-file, assign-server, unassign-server)

**Files:**

- Create: `src/mcp/tools/write-file.ts`
- Create: `src/mcp/tools/write-file.unit.test.ts`
- Create: `src/mcp/tools/assign-server.ts`
- Create: `src/mcp/tools/assign-server.unit.test.ts`
- Create: `src/mcp/tools/unassign-server.ts`
- Create: `src/mcp/tools/unassign-server.unit.test.ts`

- [ ] **Step 1: Write failing test for write-file**

Create `src/mcp/tools/write-file.unit.test.ts`:

```typescript
/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { expect } from "chai";
import * as sinon from "sinon";
import { ConnectionResolver } from "../connection";
import { handleWriteFile } from "./write-file";

describe("handleWriteFile", () => {
  let resolverStub: sinon.SinonStubbedInstance<ConnectionResolver>;

  beforeEach(() => {
    resolverStub = sinon.createStubInstance(ConnectionResolver);
  });

  afterEach(() => {
    sinon.restore();
  });

  it("writes file and returns success message", async () => {
    resolverStub.resolve.resolves({
      endpoint: "abc123",
      settings: {} as never,
    });

    const saveStub = sinon.stub().resolves({});
    const result = await handleWriteFile(
      { path: "test.py", content: 'print("hello")' },
      resolverStub,
      () => ({ save: saveStub }),
    );

    expect(saveStub.calledOnce).to.be.true;
    expect(result.content[0].text).to.contain("Successfully wrote file");
  });
});
```

- [ ] **Step 2: Write failing test for assign-server**

Create `src/mcp/tools/assign-server.unit.test.ts`:

```typescript
/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { expect } from "chai";
import * as sinon from "sinon";
import { ColabClient } from "../../colab/client";
import { Variant } from "../../colab/api";
import { handleAssignServer } from "./assign-server";

describe("handleAssignServer", () => {
  let colabClientStub: sinon.SinonStubbedInstance<ColabClient>;

  beforeEach(() => {
    colabClientStub = sinon.createStubInstance(ColabClient);
  });

  afterEach(() => {
    sinon.restore();
  });

  it("assigns a runtime and returns success", async () => {
    colabClientStub.assign.resolves({
      assignment: {
        endpoint: "abc123",
        accelerator: "T4",
        variant: Variant.GPU,
      } as never,
      isNew: true,
    });

    const result = await handleAssignServer(
      { variant: "GPU", accelerator: "T4" },
      colabClientStub,
    );

    expect(result.content[0].text).to.contain("abc123");
    expect(colabClientStub.assign.calledOnce).to.be.true;
  });

  it("defaults to CPU variant when none specified", async () => {
    colabClientStub.assign.resolves({
      assignment: {
        endpoint: "def456",
        accelerator: "CPU",
        variant: Variant.DEFAULT,
      } as never,
      isNew: true,
    });

    await handleAssignServer({}, colabClientStub);

    const callArgs = colabClientStub.assign.getCall(0).args;
    expect(callArgs[1].variant).to.equal(Variant.DEFAULT);
  });
});
```

- [ ] **Step 3: Write failing test for unassign-server**

Create `src/mcp/tools/unassign-server.unit.test.ts`:

```typescript
/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { expect } from "chai";
import * as sinon from "sinon";
import { ColabClient } from "../../colab/client";
import { handleUnassignServer } from "./unassign-server";

describe("handleUnassignServer", () => {
  let colabClientStub: sinon.SinonStubbedInstance<ColabClient>;

  beforeEach(() => {
    colabClientStub = sinon.createStubInstance(ColabClient);
  });

  afterEach(() => {
    sinon.restore();
  });

  it("unassigns the runtime and returns success", async () => {
    colabClientStub.unassign.resolves();

    const result = await handleUnassignServer(
      { endpoint: "abc123" },
      colabClientStub,
    );

    expect(colabClientStub.unassign.calledWith("abc123")).to.be.true;
    expect(result.content[0].text).to.contain("abc123");
  });
});
```

- [ ] **Step 4: Run tests to verify they fail**

```bash
npm run test:unit -- --grep "handleWriteFile|handleAssignServer|handleUnassignServer"
```

Expected: FAIL — modules not found.

- [ ] **Step 5: Implement write-file tool**

Create `src/mcp/tools/write-file.ts`:

```typescript
/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { Contents, ServerConnection } from "@jupyterlab/services";
import { ConnectionResolver } from "../connection";

interface WriteFileParams {
  path: string;
  content: string;
}

interface ToolResult {
  content: Array<{ type: "text"; text: string }>;
}

/**
 * Factory type for creating a ContentsManager from server settings.
 */
export type ContentsManagerFactory = (
  settings: ServerConnection.ISettings,
) => Pick<Contents.ContentsManager, "save">;

/**
 * Default factory that creates a real ContentsManager.
 */
export const defaultContentsManagerFactory: ContentsManagerFactory = (
  settings,
) => new Contents.ContentsManager({ serverSettings: settings });

/**
 * Handles the `colab_write_file` tool call.
 *
 * @param params - The tool input parameters.
 * @param resolver - Resolves the active Colab assignment.
 * @param createContentsManager - Factory for the Jupyter contents manager.
 * @returns The tool result indicating success.
 */
export async function handleWriteFile(
  params: WriteFileParams,
  resolver: ConnectionResolver,
  createContentsManager: ContentsManagerFactory = defaultContentsManagerFactory,
): Promise<ToolResult> {
  const { settings } = await resolver.resolve();
  const contentsManager = createContentsManager(settings);
  await contentsManager.save(params.path, {
    content: params.content,
    type: "file",
    format: "text",
  });

  return {
    content: [
      { type: "text", text: `Successfully wrote file: ${params.path}` },
    ],
  };
}
```

- [ ] **Step 6: Implement assign-server tool**

Create `src/mcp/tools/assign-server.ts`:

```typescript
/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { randomUUID } from "crypto";
import { Variant, Shape } from "../../colab/api";
import { ColabClient } from "../../colab/client";

interface AssignServerParams {
  variant?: string;
  accelerator?: string;
  shape?: string;
  version?: string;
  alias?: string;
}

interface ToolResult {
  content: Array<{ type: "text"; text: string }>;
}

/**
 * Maps a user-provided variant string to the Variant enum.
 */
function mapVariant(variant?: string): Variant {
  switch (variant?.toUpperCase()) {
    case "GPU":
      return Variant.GPU;
    case "TPU":
      return Variant.TPU;
    default:
      return Variant.DEFAULT;
  }
}

/**
 * Maps a user-provided shape string to the Shape enum.
 */
function mapShape(shape?: string): Shape {
  switch (shape?.toLowerCase()) {
    case "high-mem":
      return Shape.HIGHMEM;
    default:
      return Shape.STANDARD;
  }
}

/**
 * Handles the `colab_assign_server` tool call.
 *
 * Provisions a new Colab VM with the requested configuration.
 *
 * @param params - The tool input parameters.
 * @param colabClient - The Colab API client.
 * @returns The tool result containing assignment details.
 */
export async function handleAssignServer(
  params: AssignServerParams,
  colabClient: ColabClient,
): Promise<ToolResult> {
  const variant = mapVariant(params.variant);
  const shape = mapShape(params.shape);
  const notebookHash = randomUUID();

  const { assignment } = await colabClient.assign(notebookHash, {
    variant,
    accelerator: params.accelerator?.toUpperCase(),
    shape,
    version: params.version,
  });

  const label = params.alias ?? `${variant} ${assignment.accelerator ?? "CPU"}`;

  return {
    content: [
      {
        type: "text",
        text: `Successfully assigned Colab runtime: ${label} (${assignment.endpoint})`,
      },
    ],
  };
}
```

- [ ] **Step 7: Implement unassign-server tool**

Create `src/mcp/tools/unassign-server.ts`:

```typescript
/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { ColabClient } from "../../colab/client";

interface UnassignServerParams {
  endpoint: string;
}

interface ToolResult {
  content: Array<{ type: "text"; text: string }>;
}

/**
 * Handles the `colab_unassign_server` tool call.
 *
 * Terminates the specified Colab runtime.
 *
 * @param params - The tool input parameters.
 * @param colabClient - The Colab API client.
 * @returns The tool result confirming unassignment.
 */
export async function handleUnassignServer(
  params: UnassignServerParams,
  colabClient: ColabClient,
): Promise<ToolResult> {
  await colabClient.unassign(params.endpoint);

  return {
    content: [
      {
        type: "text",
        text: `Successfully unassigned Colab runtime: ${params.endpoint}`,
      },
    ],
  };
}
```

- [ ] **Step 8: Run tests to verify they pass**

```bash
npm run test:unit -- --grep "handleWriteFile|handleAssignServer|handleUnassignServer"
```

Expected: All tests pass.

- [ ] **Step 9: Run hygiene checks**

```bash
npm run lint && npm run format && npm run typecheck
```

- [ ] **Step 10: Commit**

```bash
git add src/mcp/tools/write-file.ts src/mcp/tools/write-file.unit.test.ts \
       src/mcp/tools/assign-server.ts src/mcp/tools/assign-server.unit.test.ts \
       src/mcp/tools/unassign-server.ts src/mcp/tools/unassign-server.unit.test.ts
git commit -m "feat(mcp): add write tools (write-file, assign-server, unassign-server)"
```

---

## Task 6: Implement execution tools (execute-headless, terminal-execution)

**Files:**

- Create: `src/mcp/tools/execute-headless.ts`
- Create: `src/mcp/tools/execute-headless.unit.test.ts`
- Create: `src/mcp/tools/terminal-execution.ts`
- Create: `src/mcp/tools/terminal-execution.unit.test.ts`

- [ ] **Step 1: Write failing test for execute-headless**

Create `src/mcp/tools/execute-headless.unit.test.ts`:

```typescript
/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { expect } from "chai";
import * as sinon from "sinon";
import { ConnectionResolver } from "../connection";
import { handleExecuteHeadless } from "./execute-headless";

describe("handleExecuteHeadless", () => {
  let resolverStub: sinon.SinonStubbedInstance<ConnectionResolver>;

  beforeEach(() => {
    resolverStub = sinon.createStubInstance(ConnectionResolver);
  });

  afterEach(() => {
    sinon.restore();
  });

  it("throws when no active runtime", async () => {
    resolverStub.resolve.rejects(new Error("No active Colab runtime found."));

    try {
      await handleExecuteHeadless({ code: "print(1)" }, resolverStub);
      expect.fail("Should have thrown");
    } catch (e) {
      expect((e as Error).message).to.contain("No active Colab runtime");
    }
  });
});
```

- [ ] **Step 2: Write failing test for terminal-execution**

Create `src/mcp/tools/terminal-execution.unit.test.ts`:

```typescript
/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { expect } from "chai";
import * as sinon from "sinon";
import { ConnectionResolver } from "../connection";
import { handleTerminalExecution } from "./terminal-execution";

describe("handleTerminalExecution", () => {
  let resolverStub: sinon.SinonStubbedInstance<ConnectionResolver>;

  beforeEach(() => {
    resolverStub = sinon.createStubInstance(ConnectionResolver);
  });

  afterEach(() => {
    sinon.restore();
  });

  it("throws when no active runtime", async () => {
    resolverStub.resolve.rejects(new Error("No active Colab runtime found."));

    try {
      await handleTerminalExecution({ command: "ls" }, resolverStub);
      expect.fail("Should have thrown");
    } catch (e) {
      expect((e as Error).message).to.contain("No active Colab runtime");
    }
  });
});
```

- [ ] **Step 3: Run tests to verify they fail**

```bash
npm run test:unit -- --grep "handleExecuteHeadless|handleTerminalExecution"
```

Expected: FAIL — modules not found.

- [ ] **Step 4: Implement execute-headless tool**

Create `src/mcp/tools/execute-headless.ts`:

```typescript
/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  KernelMessage,
  KernelManager,
  ServerConnection,
  SessionManager,
} from "@jupyterlab/services";
import { ConnectionResolver } from "../connection";

interface ExecuteHeadlessParams {
  code: string;
}

interface ToolResult {
  content: Array<{ type: "text"; text: string }>;
}

/**
 * Factory type for creating kernel infrastructure from server settings.
 * Exists to enable dependency injection in tests.
 */
export type SessionManagerFactory = (
  settings: ServerConnection.ISettings,
) => SessionManager;

/**
 * Default factory that creates a real SessionManager.
 */
export const defaultSessionManagerFactory: SessionManagerFactory = (
  settings,
) => {
  const kernelManager = new KernelManager({ serverSettings: settings });
  return new SessionManager({ serverSettings: settings, kernelManager });
};

/**
 * Handles the `colab_execute_headless` tool call.
 *
 * Starts a new Jupyter session, executes the code, collects output from the
 * IOPub channel, then shuts down the session.
 *
 * @param params - The tool input parameters.
 * @param resolver - Resolves the active Colab assignment.
 * @param createSessionManager - Factory for the Jupyter session manager.
 * @returns The tool result containing execution output.
 */
export async function handleExecuteHeadless(
  params: ExecuteHeadlessParams,
  resolver: ConnectionResolver,
  createSessionManager: SessionManagerFactory = defaultSessionManagerFactory,
): Promise<ToolResult> {
  const { settings } = await resolver.resolve();
  const sessionManager = createSessionManager(settings);

  const session = await sessionManager.startNew({
    name: "MCP Execution",
    path: `mcp_${Date.now().toString()}.ipynb`,
    type: "notebook",
    kernel: { name: "python3" },
  });

  const kernel = session.kernel;
  if (!kernel) {
    throw new Error("Failed to start kernel.");
  }

  const outputs: string[] = [];
  const future = kernel.requestExecute({ code: params.code });

  future.onIOPub = (msg: KernelMessage.IIOPubMessage) => {
    if (KernelMessage.isStreamMsg(msg)) {
      outputs.push(msg.content.text);
    } else if (
      KernelMessage.isExecuteResultMsg(msg) ||
      KernelMessage.isDisplayDataMsg(msg)
    ) {
      const data = msg.content.data as Record<string, unknown>;
      const text = data["text/plain"];
      if (typeof text === "string") {
        outputs.push(text);
      }
    } else if (KernelMessage.isErrorMsg(msg)) {
      const content = msg.content;
      outputs.push(
        `${content.ename}: ${content.evalue}\n${content.traceback.join("\n")}`,
      );
    }
  };

  await future.done;
  await session.shutdown();

  return {
    content: [{ type: "text", text: outputs.join("\n") }],
  };
}
```

- [ ] **Step 5: Implement terminal-execution tool**

Create `src/mcp/tools/terminal-execution.ts`:

```typescript
/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { randomUUID } from "crypto";
import { PageConfig } from "@jupyterlab/coreutils";
import {
  ServerConnection,
  Terminal,
  TerminalManager,
} from "@jupyterlab/services";
import { ITerminalConnection } from "@jupyterlab/services/lib/terminal/terminal";
import { log } from "../../common/logging";
import { ConnectionResolver } from "../connection";

interface TerminalExecutionParams {
  command: string;
}

interface ToolResult {
  content: Array<{ type: "text"; text: string }>;
}

/**
 * Factory type for creating a TerminalManager from server settings.
 */
export type TerminalManagerFactory = (
  settings: ServerConnection.ISettings,
) => TerminalManager;

/**
 * Default factory that creates a real TerminalManager.
 */
export const defaultTerminalManagerFactory: TerminalManagerFactory = (
  settings,
) => new TerminalManager({ serverSettings: settings });

const TIMEOUT_MS = 60000;

/**
 * Handles the `colab_terminal_execution` tool call.
 *
 * Opens a terminal session, sends the command wrapped in start/end markers,
 * collects output until the end marker is seen, then shuts down the session.
 *
 * @param params - The tool input parameters.
 * @param resolver - Resolves the active Colab assignment.
 * @param createTerminalManager - Factory for the Jupyter terminal manager.
 * @returns The tool result containing the command output.
 */
export async function handleTerminalExecution(
  params: TerminalExecutionParams,
  resolver: ConnectionResolver,
  createTerminalManager: TerminalManagerFactory = defaultTerminalManagerFactory,
): Promise<ToolResult> {
  const { settings } = await resolver.resolve();

  // Bypass the @jupyterlab/services check for terminal availability.
  PageConfig.setOption("terminalsAvailable", "true");

  const terminalManager = createTerminalManager(settings);
  let session: ITerminalConnection;
  try {
    session = await terminalManager.startNew();
  } catch (err) {
    const prefix = `Failed to start terminal session for command "${params.command}"`;
    const e = new Error(
      `${prefix}: ${err instanceof Error ? err.message : String(err)}`,
    );
    log.error(prefix, err);
    throw e;
  }

  const outputs: string[] = [];
  const startMarker = randomUUID();
  const endMarker = randomUUID();
  const start1 = startMarker.slice(0, 18);
  const start2 = startMarker.slice(18);
  const end1 = endMarker.slice(0, 18);
  const end2 = endMarker.slice(18);

  const donePromise = new Promise<void>((resolve, reject) => {
    const timeoutId = setTimeout(() => {
      cleanup();
      reject(new Error(`Command timed out after ${TIMEOUT_MS.toString()}ms`));
    }, TIMEOUT_MS);

    const handler = (
      _: Terminal.ITerminalConnection,
      msg: Terminal.IMessage,
    ) => {
      if (msg.type === "stdout" && msg.content) {
        const text = msg.content[0];
        if (typeof text === "string") {
          outputs.push(text);
          if (outputs.join("").includes(endMarker)) {
            cleanup();
            resolve();
          }
        }
      }
    };

    function cleanup() {
      session.messageReceived.disconnect(handler);
      clearTimeout(timeoutId);
    }

    session.messageReceived.connect(handler);
  });

  session.send({
    type: "stdin",
    content: [
      `echo "${start1}""${start2}" ; (${params.command}) ; echo "${end1}""${end2}"\n`,
    ],
  });

  try {
    await donePromise;
  } finally {
    await session.shutdown();
  }

  const fullOutput = outputs.join("");
  let cleanedOutput = fullOutput;

  const startIndex = fullOutput.indexOf(startMarker);
  const endIndex = fullOutput.indexOf(endMarker);

  if (startIndex !== -1 && endIndex !== -1 && endIndex > startIndex) {
    cleanedOutput = fullOutput.substring(
      startIndex + startMarker.length,
      endIndex,
    );
  } else {
    cleanedOutput = fullOutput.split(endMarker)[0];
  }

  // Strip ANSI escape codes.
  // eslint-disable-next-line no-control-regex
  const ansiRegex = /\x1B(?:[@-Z\\-_]|\[[0-?]*[ -/]*[@-~])/g;
  const noAnsiOutput = cleanedOutput.replace(ansiRegex, "").trim();

  return {
    content: [{ type: "text", text: noAnsiOutput }],
  };
}
```

- [ ] **Step 6: Run tests to verify they pass**

```bash
npm run test:unit -- --grep "handleExecuteHeadless|handleTerminalExecution"
```

Expected: All tests pass.

- [ ] **Step 7: Run hygiene checks**

```bash
npm run lint && npm run format && npm run typecheck
```

- [ ] **Step 8: Commit**

```bash
git add src/mcp/tools/execute-headless.ts src/mcp/tools/execute-headless.unit.test.ts \
       src/mcp/tools/terminal-execution.ts src/mcp/tools/terminal-execution.unit.test.ts
git commit -m "feat(mcp): add execution tools (execute-headless, terminal-execution)"
```

---

## Task 7: Wire up the MCP server entry point

**Files:**

- Modify: `src/mcp/server.ts`
- Create: `src/mcp/server.unit.test.ts`

- [ ] **Step 1: Write failing integration test**

Create `src/mcp/server.unit.test.ts`:

```typescript
/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { expect } from "chai";
import { handleServerStatus } from "./tools/server-status";
import { handleReadFile } from "./tools/read-file";
import { handleWriteFile } from "./tools/write-file";
import { handleListDirectory } from "./tools/list-directory";
import { handleAssignServer } from "./tools/assign-server";
import { handleUnassignServer } from "./tools/unassign-server";
import { handleExecuteHeadless } from "./tools/execute-headless";
import { handleTerminalExecution } from "./tools/terminal-execution";
import { TokenProvider } from "./auth";
import { ConnectionResolver } from "./connection";

/**
 * Smoke test that all tool handlers and infrastructure modules are importable
 * and have the expected exports. This validates the public API surface of the
 * MCP server without requiring a running Colab backend.
 */
describe("MCP Server module surface", () => {
  it("exports all tool handlers as functions", () => {
    expect(handleServerStatus).to.be.a("function");
    expect(handleReadFile).to.be.a("function");
    expect(handleWriteFile).to.be.a("function");
    expect(handleListDirectory).to.be.a("function");
    expect(handleAssignServer).to.be.a("function");
    expect(handleUnassignServer).to.be.a("function");
    expect(handleExecuteHeadless).to.be.a("function");
    expect(handleTerminalExecution).to.be.a("function");
  });

  it("exports infrastructure classes", () => {
    expect(TokenProvider).to.be.a("function");
    expect(ConnectionResolver).to.be.a("function");
  });
});
```

- [ ] **Step 2: Run test to verify it passes** (this test only checks imports, should pass immediately)

```bash
npm run test:unit -- --grep "MCP Server module surface"
```

Expected: PASS.

- [ ] **Step 3: Implement the full MCP server entry point**

Replace the contents of `src/mcp/server.ts`:

```typescript
/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { ColabClient } from "../colab/client";
import { TokenProvider } from "./auth";
import { ConnectionResolver } from "./connection";
import { handleAssignServer } from "./tools/assign-server";
import { handleExecuteHeadless } from "./tools/execute-headless";
import { handleListDirectory } from "./tools/list-directory";
import { handleReadFile } from "./tools/read-file";
import { handleServerStatus } from "./tools/server-status";
import { handleTerminalExecution } from "./tools/terminal-execution";
import { handleUnassignServer } from "./tools/unassign-server";
import { handleWriteFile } from "./tools/write-file";

const VERSION = "0.7.5";

const DEFAULT_COLAB_DOMAIN = "https://colab.research.google.com";
const DEFAULT_COLAB_GAPI_DOMAIN = "https://colab.pa.googleapis.com";

/**
 * Entry point for the standalone Colab MCP server.
 * Runs as a stdio process, communicating via JSON-RPC over stdin/stdout.
 */
async function main(): Promise<void> {
  const tokenProvider = new TokenProvider(process.env["COLAB_ACCESS_TOKEN"]);
  const colabDomain = new URL(
    process.env["COLAB_DOMAIN"] ?? DEFAULT_COLAB_DOMAIN,
  );
  const colabGapiDomain = new URL(
    process.env["COLAB_GAPI_DOMAIN"] ?? DEFAULT_COLAB_GAPI_DOMAIN,
  );

  const colabClient = ColabClient.create(
    colabDomain,
    colabGapiDomain,
    { appName: "colab-mcp", extensionVersion: VERSION },
    () => tokenProvider.getAccessToken(),
    undefined,
  );

  const connectionResolver = new ConnectionResolver(colabClient);

  const server = new McpServer({
    name: "Google Colab",
    version: VERSION,
  });

  // Read-only tools
  server.tool(
    "colab_server_status",
    "Retrieves the current hardware status, RAM/Disk usage, and quota.",
    {},
    { readOnlyHint: true, title: "Colab Server Status" },
    async () => handleServerStatus(colabClient),
  );

  server.tool(
    "colab_read_file",
    "Reads a file from the assigned Colab VM.",
    { path: z.string().describe("The path to the file on the Colab VM.") },
    { readOnlyHint: true, title: "Read File from Colab" },
    async ({ path }) => handleReadFile({ path }, connectionResolver),
  );

  server.tool(
    "colab_list_directory",
    "Lists the contents of a directory on the assigned Colab VM.",
    { path: z.string().describe("The path to the directory.") },
    { readOnlyHint: true, title: "List Directory on Colab" },
    async ({ path }) => handleListDirectory({ path }, connectionResolver),
  );

  // Mutating tools
  server.tool(
    "colab_assign_server",
    "Provisions a new Colab VM.",
    {
      variant: z
        .enum(["CPU", "GPU", "TPU"])
        .optional()
        .describe("The runtime variant."),
      accelerator: z
        .string()
        .optional()
        .describe("Accelerator type (e.g., T4, V100, A100)."),
      shape: z
        .enum(["standard", "high-mem"])
        .optional()
        .describe("Machine shape."),
      version: z.string().optional().describe("Server version label."),
      alias: z.string().optional().describe("A friendly name for the server."),
    },
    { title: "Assign Colab Server" },
    async (params) => handleAssignServer(params, colabClient),
  );

  server.tool(
    "colab_unassign_server",
    "Terminates the specified Colab VM.",
    {
      endpoint: z.string().describe("The endpoint of the server to unassign."),
    },
    { destructiveHint: true, title: "Unassign Colab Server" },
    async ({ endpoint }) => handleUnassignServer({ endpoint }, colabClient),
  );

  server.tool(
    "colab_write_file",
    "Writes a file to the assigned Colab VM.",
    {
      path: z.string().describe("The path where the file should be written."),
      content: z.string().describe("The content to write to the file."),
    },
    { destructiveHint: true, title: "Write File to Colab" },
    async ({ path, content }) =>
      handleWriteFile({ path, content }, connectionResolver),
  );

  server.tool(
    "colab_execute_headless",
    "Runs Python code in a background kernel on the assigned Colab VM.",
    { code: z.string().describe("The Python code to execute.") },
    { title: "Execute Code (Headless)" },
    async ({ code }) => handleExecuteHeadless({ code }, connectionResolver),
  );

  server.tool(
    "colab_terminal_execution",
    "Executes a bash command in the terminal on the assigned Colab VM.",
    { command: z.string().describe("The bash command to execute.") },
    { title: "Execute Terminal Command" },
    async ({ command }) =>
      handleTerminalExecution({ command }, connectionResolver),
  );

  // Start stdio transport
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

void main();
```

- [ ] **Step 4: Verify full build succeeds**

```bash
npm run build:extension
```

Expected: Both Extension and MCP Server build successfully.

- [ ] **Step 5: Verify the MCP server binary starts**

```bash
echo '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2024-11-05","capabilities":{},"clientInfo":{"name":"test","version":"1.0"}}}' | node out/mcp-server.js 2>/dev/null | head -c 500
```

Expected: JSON-RPC response with server info and capabilities listing 8 tools.

- [ ] **Step 6: Run hygiene checks**

```bash
npm run lint && npm run format && npm run typecheck
```

- [ ] **Step 7: Run all unit tests**

```bash
npm run test:unit
```

Expected: All tests pass (both new MCP tests and existing extension tests).

- [ ] **Step 8: Commit**

```bash
git add src/mcp/server.ts src/mcp/server.unit.test.ts
git commit -m "feat(mcp): wire up MCP server entry point with all 8 tools"
```

---

## Task 8: Update VS Code extension integration

**Files:**

- Modify: `src/extension.ts`
- Modify: `src/colab/tools/registry.ts`
- Modify: `package.json`
- Delete: 8 PoC tool files + 8 test files

- [ ] **Step 1: Delete the 8 PoC tool files and their tests**

```bash
rm src/colab/tools/assign-runtime.ts \
   src/colab/tools/assign-runtime.unit.test.ts \
   src/colab/tools/unassign-runtime.ts \
   src/colab/tools/unassign-runtime.unit.test.ts \
   src/colab/tools/status.ts \
   src/colab/tools/status.unit.test.ts \
   src/colab/tools/execute-headless.ts \
   src/colab/tools/execute-headless.unit.test.ts \
   src/colab/tools/tty.ts \
   src/colab/tools/tty.unit.test.ts \
   src/colab/tools/read-file.ts \
   src/colab/tools/read-file.unit.test.ts \
   src/colab/tools/write-file.ts \
   src/colab/tools/write-file.unit.test.ts \
   src/colab/tools/list-directory.ts \
   src/colab/tools/list-directory.unit.test.ts
```

- [ ] **Step 2: Rewrite `src/colab/tools/registry.ts`**

Replace the entire file with:

```typescript
/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { Jupyter } from "@vscode/jupyter-extension";
import vscode from "vscode";
import { GoogleAuthProvider } from "../../auth/auth-provider";
import { REQUIRED_SCOPES } from "../../auth/scopes";
import { ExecuteNotebookTool } from "./execute-notebook";

/**
 * Registers VS Code-only language model tools and the MCP server provider.
 *
 * The 8 Colab runtime tools (assign, unassign, status, execute-headless,
 * terminal, read-file, write-file, list-directory) are provided by the
 * bundled MCP server. Only `ExecuteNotebookTool` remains as a native VS Code
 * tool because it requires `vscode.window.activeNotebookEditor`.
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

  // VS Code-only tool: execute code in the active notebook editor.
  disposables.push(
    vscode.lm.registerTool(
      "colab_execute_notebook",
      new ExecuteNotebookTool(vscode, jupyter),
    ),
  );

  // MCP server provider: spawns the bundled MCP server as a stdio process.
  const changeEmitter = new vscode.EventEmitter<void>();
  disposables.push(changeEmitter);

  disposables.push(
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
      resolveMcpServerDefinition: async (
        server: vscode.McpServerDefinition,
      ) => {
        const session = await GoogleAuthProvider.getOrCreateSession(
          vscode,
          REQUIRED_SCOPES,
        );
        if (server instanceof vscode.McpStdioServerDefinition) {
          server.env = {
            COLAB_ACCESS_TOKEN: session.accessToken,
          };
        }
        return server;
      },
    }),
  );

  return vscode.Disposable.from(...disposables);
}
```

- [ ] **Step 3: Update `src/extension.ts`**

The `registerLanguageModelTools` call signature changes. Find (around line 191):

```typescript
const disposeLmTools = registerLanguageModelTools(
  context,
  colabClient,
  assignmentManager,
  jupyterConnections,
  jupyter.exports,
);
```

Replace with:

```typescript
const disposeLmTools = registerLanguageModelTools(context, jupyter.exports);
```

- [ ] **Step 4: Update `package.json` — replace `languageModelTools`, add `mcpServerDefinitionProviders`**

In `package.json`, replace the entire `languageModelTools` array (lines ~359-550) with:

```json
    "languageModelTools": [
      {
        "name": "colab_execute_notebook",
        "displayName": "Execute Code (Notebook)",
        "modelDescription": "Runs Python code in the active VS Code notebook editor.",
        "toolReferenceName": "executeColabServerNotebook",
        "canBeReferencedInPrompt": true,
        "inputSchema": {
          "type": "object",
          "properties": {
            "code": {
              "type": "string",
              "description": "The Python code to execute."
            }
          },
          "required": [
            "code"
          ]
        }
      }
    ],
    "mcpServerDefinitionProviders": [
      {
        "id": "colabMcp",
        "label": "Google Colab"
      }
    ]
```

- [ ] **Step 5: Verify full build succeeds**

```bash
npm run build
```

Expected: Extension, MCP Server, and typecheck all pass.

- [ ] **Step 6: Run all unit tests**

```bash
npm run test:unit
```

Expected: All tests pass. The deleted PoC tests no longer run; new MCP tests and `ExecuteNotebookTool` test pass.

- [ ] **Step 7: Run hygiene checks**

```bash
npm run lint && npm run format && npm run typecheck
```

- [ ] **Step 8: Commit**

```bash
git add -A
git commit -m "refactor: replace VS Code LanguageModelTools with MCP server provider"
```

---

## Task 9: Add npm package definition and final verification

**Files:**

- Create: `package.mcp.json`

- [ ] **Step 1: Create `package.mcp.json`**

Create `package.mcp.json` in the project root:

```json
{
  "name": "@googlecolab/mcp",
  "version": "0.7.5",
  "description": "MCP server for Google Colab — provision VMs, execute code, manage files.",
  "license": "Apache-2.0",
  "repository": {
    "type": "git",
    "url": "https://github.com/googlecolab/colab-vscode"
  },
  "bin": {
    "colab-mcp": "./mcp-server.js"
  },
  "files": ["mcp-server.js"],
  "engines": {
    "node": ">=18"
  },
  "keywords": ["mcp", "colab", "google", "jupyter", "gpu", "machine-learning"]
}
```

- [ ] **Step 2: Run the complete build**

```bash
npm run build
```

Expected: All builds pass.

- [ ] **Step 3: Run all unit tests**

```bash
npm run test:unit
```

Expected: All pass.

- [ ] **Step 4: Run full hygiene suite**

```bash
npm run lint && npm run format && npm run typecheck
```

Expected: All pass.

- [ ] **Step 5: Verify the MCP server binary lists all 8 tools**

```bash
echo '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2024-11-05","capabilities":{},"clientInfo":{"name":"test","version":"1.0"}}}
{"jsonrpc":"2.0","id":2,"method":"tools/list","params":{}}' | node out/mcp-server.js 2>/dev/null
```

Expected: Response includes 8 tools: `colab_assign_server`, `colab_unassign_server`, `colab_server_status`, `colab_execute_headless`, `colab_terminal_execution`, `colab_read_file`, `colab_write_file`, `colab_list_directory`.

- [ ] **Step 6: Commit**

```bash
git add package.mcp.json
git commit -m "build: add npm package definition for @googlecolab/mcp"
```
