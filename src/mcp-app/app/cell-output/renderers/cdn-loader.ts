/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

/** Cache of in-flight or completed script loads keyed by URL. */
const loadCache = new Map<string, Promise<void>>();

/**
 * Loads an external script from a CDN by appending a `<script>` tag.
 *
 * Returns a cached promise if the same URL has already been requested,
 * so each script is loaded at most once per page lifetime.
 *
 * @param src - The full URL of the script to load.
 * @returns A promise that resolves when the script has loaded,
 * or rejects if loading fails.
 */
export function loadScript(src: string): Promise<void> {
  const cached = loadCache.get(src);
  if (cached) return cached;

  const promise = new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.onload = () => {
      resolve();
    };
    script.onerror = () => {
      reject(new Error(`Failed to load script: ${src}`));
    };
    document.head.appendChild(script);
  });

  loadCache.set(src, promise);
  return promise;
}
