/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { ResourceStash } from './resource-stash.js';

/** Result shape returned by the `fetch_cell_resource` tool handler. */
export interface FetchCellResourceResult {
  /** The text content blocks. */
  content: { type: 'text'; text: string }[];
  /** Whether the result represents an error. */
  isError?: boolean;
}

/**
 * Handles the `fetch_cell_resource` app-only tool call.
 *
 * Retrieves a previously stashed resource by ID. This tool is hidden
 * from the LLM and called by the UI iframe via `app.callServerTool()`
 * to lazily load large binary data replaced by resource markers.
 *
 * @param params - The tool parameters containing the resource ID.
 * @param stash - The resource stash to fetch from.
 * @returns A result with the resource data, or an error if not found.
 */
export function handleFetchCellResource(
  params: { resource_id: string },
  stash: ResourceStash,
): FetchCellResourceResult {
  const resource = stash.fetch(params.resource_id);
  if (!resource) {
    return {
      content: [
        {
          type: 'text',
          text: `Resource "${params.resource_id}" not found`,
        },
      ],
      isError: true,
    };
  }
  return {
    content: [
      {
        type: 'text',
        text: JSON.stringify({ mime: resource.mime, data: resource.data }),
      },
    ],
  };
}
