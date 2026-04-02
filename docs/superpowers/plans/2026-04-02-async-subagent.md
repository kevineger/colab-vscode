# Async Subagent Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn Colab into an autonomous host for long-running subagents by extracting tool logic into pure operations, exposing them via an out-of-process MCP server for CLI tools, and providing an agent skill definition.

**Architecture:**

1. `src/colab/operations/`: Pure functions containing the business logic of tools, avoiding VS Code dependencies where possible.
2. `async-subagent/`: A new npm package implementing an MCP server that uses the pure operations. Includes a minimal `vscode` stub to allow importing from `src/`. Uses Application Default Credentials (ADC).
3. `colab-async-subagent.md`: The agent skill that instructs LLMs to deploy long-running tasks.
4. `src/colab/tools/`: VS Code native wrappers that simply call the pure operations in-process.

**Tech Stack:** TypeScript, Model Context Protocol (`@modelcontextprotocol/sdk`), `google-auth-library`.

---

### Task 1: Create the Universal Agent Skill

**Files:**

- Create: `skills/colab-async-subagent.md`

- [ ] **Step 1: Create the skill directory and file**

```bash
mkdir -p skills
```

- [ ] **Step 2: Write the skill markdown definition**

```markdown
# Skill: colab-async-subagent

Use this skill when the user asks you to perform a task that will take a long time (> 5 minutes) or requires massive compute (e.g., fine-tuning, large-scale scraping).

Instead of executing the task synchronously and keeping the local IDE/CLI blocked, you must write an autonomous Python script and run it in the background on Colab.

## Steps

1. Generate `subagent.py` implementing the task. The script MUST contain a loop and write a JSON line to `/content/status.jsonl` every iteration to report progress.
2. Upload the script to Colab using the `colab_write_file` tool.
3. Execute the script in a detached background process using the `colab_tty` tool: `nohup python /content/subagent.py &`.
4. Tell the user the job has started and they can close their client.
5. If the user asks for status later, use `colab_read_file` on `/content/status.jsonl` to provide an update.
```

- [ ] **Step 3: Commit**

```bash
git add skills/colab-async-subagent.md
git commit -m "feat: add colab-async-subagent skill definition"
```

### Task 2: Setup the `async-subagent` NPM Package

**Files:**

- Create: `async-subagent/package.json`
- Create: `async-subagent/tsconfig.json`
- Modify: `package.json` (root)

- [ ] **Step 1: Configure npm workspace in root `package.json`**

Edit `package.json` to add the `workspaces` array. Note: preserve existing fields.

```json
  "workspaces": [
    "async-subagent"
  ],
```

- [ ] **Step 2: Create `async-subagent` package setup**

```bash
mkdir -p async-subagent/src
```

Create `async-subagent/package.json`:

```json
{
  "name": "@googlecolab/mcp",
  "version": "0.1.0",
  "description": "Colab MCP Server",
  "main": "out/index.js",
  "type": "module",
  "scripts": {
    "build": "tsc"
  },
  "dependencies": {
    "@modelcontextprotocol/sdk": "^1.0.1",
    "google-auth-library": "^9.14.0",
    "node-fetch": "^3.3.2"
  },
  "devDependencies": {
    "typescript": "^5.5.0",
    "@types/node": "^20.0.0"
  }
}
```

Create `async-subagent/tsconfig.json`:

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "outDir": "out",
    "rootDir": "src",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true,
    "paths": {
      "colab-vscode/*": ["../src/*"]
    }
  },
  "include": ["src/**/*"]
}
```

- [ ] **Step 3: Install dependencies**

```bash
npm install
```

- [ ] **Step 4: Commit**

```bash
git add package.json async-subagent/package.json async-subagent/tsconfig.json package-lock.json
git commit -m "chore: setup async-subagent workspace and dependencies"
```

### Task 3: Extract Tool Operations

**Files:**

- Create: `src/colab/operations/file-operations.ts`
- Modify: `src/colab/tools/read-file.ts`
- Modify: `src/colab/tools/write-file.ts`

- [ ] **Step 1: Write pure operations**

Create `src/colab/operations/file-operations.ts`:

```typescript
import { JupyterConnectionManager } from "../../jupyter/contents/sessions";

export async function readFileOperation(
  jupyterConnections: JupyterConnectionManager,
  endpoint: string,
  path: string,
): Promise<string> {
  const contentsApi = await jupyterConnections.getOrCreate(endpoint);
  const content = await contentsApi.get({ path, content: 1 });

  if (content.type !== "file" && content.type !== "notebook") {
    throw new Error(`Path '${path}' is not a file (type: ${content.type})`);
  }

  return content.content as string;
}

export async function writeFileOperation(
  jupyterConnections: JupyterConnectionManager,
  endpoint: string,
  path: string,
  content: string,
): Promise<void> {
  const contentsApi = await jupyterConnections.getOrCreate(endpoint);
  await contentsApi.save({
    path,
    contents: {
      type: "file",
      format: "text",
      content: content,
    },
  });
}
```

- [ ] **Step 2: Refactor native tools to use operations**

Modify `src/colab/tools/read-file.ts` `invoke` method:

```typescript
  async invoke(
    options: vscode.LanguageModelToolInvocationOptions<ReadFileParams>,
    _token: vscode.CancellationToken,
  ): Promise<vscode.LanguageModelToolResult> {
    const { path } = options.input;

    const server = await this.assignmentManager.latestServer();
    if (!server) {
      throw new Error('No assigned Colab runtime found.');
    }

    const { readFileOperation } = await import('../operations/file-operations');
    const content = await readFileOperation(this.jupyterConnections, server.endpoint, path);

    return new this.vs.LanguageModelToolResult([
      new this.vs.LanguageModelTextPart(content),
    ]);
  }
```

Modify `src/colab/tools/write-file.ts` `invoke` method similarly, calling `writeFileOperation`.

- [ ] **Step 3: Verify tests pass**

```bash
npm run test:unit
```

Expected: PASS

- [ ] **Step 4: Commit**

```bash
git add src/colab/operations/file-operations.ts src/colab/tools/read-file.ts src/colab/tools/write-file.ts
git commit -m "refactor: extract file operations from tools"
```

### Task 4: Implement the MCP Server

**Files:**

- Create: `async-subagent/src/vscode-mock.ts`
- Create: `async-subagent/src/index.ts`

- [ ] **Step 1: Create minimal VS Code stub for CLI out-of-process usage**

Create `async-subagent/src/vscode-mock.ts`:

```typescript
import { createRequire } from "module";
const require = createRequire(import.meta.url);
const Module = require("module");

// Minimal mock to prevent crashes when importing from colab-vscode
const vscodeMock = {
  Uri: { parse: (s: string) => ({ fsPath: s }) },
  EventEmitter: class {
    event = () => {};
    fire() {}
  },
  Disposable: { from: () => ({ dispose: () => {} }) },
  window: { showInformationMessage: () => {} },
  workspace: { getConfiguration: () => ({ get: () => undefined }) },
};

const originalLoad = Module._load;
Module._load = function (request: string, parent: any, isMain: boolean) {
  if (request === "vscode") return vscodeMock;
  return originalLoad.apply(this, arguments);
};
```

- [ ] **Step 2: Implement MCP Server entry point**

Create `async-subagent/src/index.ts`:

```typescript
import "./vscode-mock.js";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { GoogleAuth } from "google-auth-library";
import { ColabClient } from "colab-vscode/colab/client";
import { JupyterConnectionManager } from "colab-vscode/jupyter/contents/sessions";
import { readFileOperation } from "colab-vscode/colab/operations/file-operations";

const server = new Server(
  { name: "@googlecolab/mcp", version: "0.1.0" },
  { capabilities: { tools: {} } },
);

const auth = new GoogleAuth({
  scopes: ["https://www.googleapis.com/auth/cloud-platform"],
});

server.setRequestHandler(ListToolsRequestSchema, async () => {
  return {
    tools: [
      {
        name: "colab_read_file",
        description: "Read a file from Colab",
        inputSchema: {
          type: "object",
          properties: { path: { type: "string" } },
          required: ["path"],
        },
      },
    ],
  };
});

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  if (request.params.name === "colab_read_file") {
    const client = await auth.getClient();
    const token = await client.getAccessToken();
    const colab = new ColabClient(
      "https://colab.research.google.com",
      async () => token.token!,
    );
    const assignment = await colab.assignment({ shape: 0, variant: 1 }); // DEFAULT cpu
    const jupyter = new JupyterConnectionManager(colab);
    const content = await readFileOperation(
      jupyter,
      assignment.endpoint,
      String(request.params.arguments?.path),
    );
    return { content: [{ type: "text", text: content }] };
  }
  throw new Error("Tool not found");
});

const transport = new StdioServerTransport();
server.connect(transport).catch(console.error);
```

- [ ] **Step 3: Compile and run MCP Server to test**

```bash
cd async-subagent && npm run build
node out/index.js
```

Expected: The process starts and waits for stdio input. Kill it with Ctrl+C.

- [ ] **Step 4: Commit**

```bash
git add async-subagent/src
git commit -m "feat: implement initial MCP server with ADC auth"
```
