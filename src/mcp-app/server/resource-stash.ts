/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { STASHABLE_MIMES } from './mime-types.js';
import { StashedResource, RESOURCE_MARKER, OutputItem } from './types.js';

const DEFAULT_MAX_RESOURCES = 500;
const DEFAULT_TTL_MS = 60 * 60 * 1000;

const STASH_THRESHOLD_BYTES = 2048;

/**
 * An LRU-style cache for large binary resources extracted from cell outputs.
 *
 * Resources are evicted when the stash exceeds `maxResources` (oldest first)
 * or when they expire past `ttlMs`. Call `gc()` periodically to reap expired
 * entries.
 */
export class ResourceStash {
  private readonly resources = new Map<string, StashedResource>();
  private counter = 0;

  /**
   * Creates a new {@link ResourceStash}.
   *
   * @param maxResources - Maximum number of resources to
   * keep in the stash.
   * @param ttlMs - Time-to-live in milliseconds for stashed
   * resources.
   */
  constructor(
    private readonly maxResources = DEFAULT_MAX_RESOURCES,
    private readonly ttlMs = DEFAULT_TTL_MS,
  ) {}

  /**
   * Stashes a resource and returns its unique ID.
   *
   * If the stash is at capacity, the oldest entry is evicted first.
   *
   * @param mime - The MIME type of the resource.
   * @param data - The serialized resource data.
   * @returns The unique resource ID.
   */
  stash(mime: string, data: string): string {
    if (this.resources.size >= this.maxResources) {
      let oldestKey: string | undefined;
      let oldestTime = Infinity;
      for (const [key, value] of this.resources) {
        if (value.createdAt < oldestTime) {
          oldestTime = value.createdAt;
          oldestKey = key;
        }
      }
      if (oldestKey !== undefined) {
        this.resources.delete(oldestKey);
      }
    }
    const id = `r${Date.now().toString(36)}-${(this.counter++).toString(36)}`;
    this.resources.set(id, { mime, data, createdAt: Date.now() });
    return id;
  }

  /**
   * Returns the stashed resource for the given ID, or undefined.
   *
   * @param id - The resource ID to look up.
   * @returns The stashed resource, or undefined.
   */
  fetch(id: string): StashedResource | undefined {
    return this.resources.get(id);
  }

  /** Removes all entries older than `ttlMs`. */
  gc(): void {
    const now = Date.now();
    for (const [key, value] of this.resources) {
      if (now - value.createdAt > this.ttlMs) {
        this.resources.delete(key);
      }
    }
  }
}

/**
 * Replaces large binary data in output MIME bundles with resource markers.
 *
 * Only MIME types in `STASHABLE_MIMES` whose serialized size exceeds
 * `STASH_THRESHOLD_BYTES` are replaced. The original data is stored in the
 * provided `stash` and can be fetched lazily by the UI.
 *
 * Mutates `outputs` in place and returns the same array.
 *
 * @param outputs - The output items to compact in place.
 * @param stash - The resource stash to store large data in.
 * @returns The same outputs array, mutated in place.
 */
export function compactOutputs(
  outputs: OutputItem[],
  stash: ResourceStash,
): OutputItem[] {
  for (const output of outputs) {
    if (!output.data) continue;
    for (const [mime, value] of Object.entries(output.data)) {
      if (!STASHABLE_MIMES.has(mime)) continue;
      const serialized =
        typeof value === 'string' ? value : JSON.stringify(value);
      if (serialized.length < STASH_THRESHOLD_BYTES) continue;
      const id = stash.stash(mime, serialized);
      output.data[mime] = `${RESOURCE_MARKER}${id}`;
    }
  }
  return outputs;
}
