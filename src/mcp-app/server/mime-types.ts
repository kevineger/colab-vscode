/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

/** MIME types for raster and vector image formats. */
export const IMAGE_MIMES: ReadonlySet<string> = new Set([
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
  'image/svg+xml',
]);

/**
 * MIME types eligible for stashing as binary resources.
 *
 * Includes all image types plus PDF and Plotly JSON.
 */
export const STASHABLE_MIMES: ReadonlySet<string> = new Set([
  ...IMAGE_MIMES,
  'application/pdf',
  'application/vnd.plotly.v1+json',
  'application/vnd.vegalite.v5+json',
  'application/vnd.vegalite.v4+json',
]);

/**
 * Preferred rendering order for MIME bundles, richest first.
 *
 * When a MIME bundle contains multiple supported types, the first
 * match in this list is selected.
 */
export const MIME_PRIORITY: readonly string[] = [
  'application/vnd.plotly.v1+json',
  'application/vnd.vegalite.v5+json',
  'application/vnd.vegalite.v4+json',
  'image/svg+xml',
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
  'text/html',
  'text/markdown',
  'text/latex',
  'application/json',
  'text/plain',
];
