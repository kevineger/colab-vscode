/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Watches `src/mcp-app/dist/` and copies changes to `out/mcp-app/`.
 *
 * In the `watch:mcp-app` dev flow, Vite rebuilds the Preact UI into
 * `src/mcp-app/dist/` and esbuild bundles the MCP server into
 * `out/mcp-server.js`. The server reads UI HTML from `out/mcp-app/`
 * at runtime. This script bridges the two by copying Vite's output
 * whenever it changes.
 */

import { watch, cpSync, mkdirSync, existsSync } from 'fs';
import { resolve } from 'path';

const src = resolve('src/mcp-app/dist');
const dest = resolve('out/mcp-app');

function copy(): void {
  if (!existsSync(src)) return;
  mkdirSync(dest, { recursive: true });
  cpSync(src, dest, { recursive: true });
  console.log('📋 Synced MCP App UI → out/mcp-app/');
}

// Initial copy.
copy();

// Watch for changes (recursive).
watch(src, { recursive: true }, (_event, filename) => {
  if (filename) {
    copy();
  }
});

console.log(`👀 Watching ${src} for changes…`);
