/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { resolve } from 'path';
import preact from '@preact/preset-vite';
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

export default defineConfig({
  plugins: [preact(), viteSingleFile()],
  root: resolve(__dirname, 'app'),
  build: {
    outDir: resolve(__dirname, 'dist'),
    emptyDirOnBuild: true,
    rollupOptions: {
      input: {
        'cell-output': resolve(__dirname, 'app/cell-output/index.html'),
      },
    },
  },
});
