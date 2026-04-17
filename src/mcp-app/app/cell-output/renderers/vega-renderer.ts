/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { RESOURCE_MARKER } from '../../../server/types.js';
import { loadScript } from './cdn-loader';

/**
 * CDN URLs for the Vega stack.
 *
 * `vega-embed@7` bundles `vega-interpreter`, a CSP-safe expression
 * evaluator that replaces Vega's default `eval()`-based compiler.
 * Passing `ast: true` to `vegaEmbed()` activates it automatically.
 */
const VEGA_CDN_URL =
  'https://cdn.jsdelivr.net/npm/vega@5/build/vega.min.js';
const VEGA_LITE_CDN_URL =
  'https://cdn.jsdelivr.net/npm/vega-lite@5/build/vega-lite.min.js';
const VEGA_EMBED_CDN_URL =
  'https://cdn.jsdelivr.net/npm/vega-embed@7/build/vega-embed.min.js';

/**
 * Minimal type for the global vegaEmbed function.
 *
 * @param el - The DOM element to embed into.
 * @param spec - The Vega or Vega-Lite spec.
 * @param opts - Optional embed options.
 * @returns A promise resolving when the embed is complete.
 */
type VegaEmbedFn = (
  el: HTMLElement,
  spec: object,
  opts?: Record<string, unknown>,
) => Promise<unknown>;

/** Augments the global window with the optional vegaEmbed global. */
declare global {
  /** vegaEmbed global injected by CDN script. */
  // eslint-disable-next-line no-var
  var vegaEmbed: VegaEmbedFn | undefined;
}

/** Cached promise for the Vega stack load. */
let vegaLoadPromise: Promise<void> | undefined;

/**
 * Ensures the Vega stack (vega, vega-lite, vega-embed) is loaded.
 *
 * Scripts must load sequentially: vega → vega-lite → vega-embed.
 * `vega-embed@7` includes `vega-interpreter` in its bundle.
 *
 * @returns A promise that resolves when vegaEmbed is available.
 */
function ensureVega(): Promise<void> {
  if (getVegaEmbed()) return Promise.resolve();
  if (vegaLoadPromise) return vegaLoadPromise;
  vegaLoadPromise = (async () => {
    await loadScript(VEGA_CDN_URL);
    await loadScript(VEGA_LITE_CDN_URL);
    await loadScript(VEGA_EMBED_CDN_URL);
  })();
  return vegaLoadPromise;
}

/**
 * Returns the global vegaEmbed function if available.
 *
 * @returns The vegaEmbed function, or undefined.
 */
function getVegaEmbed(): VegaEmbedFn | undefined {
  if (typeof globalThis.vegaEmbed === 'function') {
    return globalThis.vegaEmbed;
  }
  return undefined;
}

/**
 * Parses a Vega-Lite spec from unknown data.
 *
 * @param data - The Vega-Lite spec data (string or object).
 * @returns The parsed spec object.
 */
function parseSpec(data: unknown): object {
  if (typeof data === 'string') {
    return JSON.parse(data) as object;
  }
  if (typeof data === 'object' && data !== null) {
    return data;
  }
  throw new Error(
    'Invalid Vega-Lite spec: expected string or object',
  );
}

/** Vega-Lite MIME types supported by this renderer. */
export const VEGA_MIMES = [
  'application/vnd.vegalite.v5+json',
  'application/vnd.vegalite.v4+json',
] as const;

/**
 * Renders a Vega-Lite chart into the given container.
 *
 * Loads the Vega stack from CDN on first use. Uses `ast: true`
 * which activates `vega-interpreter` (bundled in vega-embed@7)
 * for CSP-safe expression evaluation without `eval()`.
 *
 * @param data - The Vega-Lite JSON spec (string or object).
 * @param container - The DOM element to render into.
 * @param mime - The MIME type being rendered.
 */
export async function renderVega(
  data: unknown,
  container: HTMLElement,
  mime?: string,
): Promise<void> {
  // Handle resource marker placeholders.
  if (
    typeof data === 'string' &&
    data.startsWith(RESOURCE_MARKER)
  ) {
    const resourceId = data.slice(RESOURCE_MARKER.length);
    const wrapper = document.createElement('div');
    wrapper.className = 'output-vega';
    wrapper.setAttribute('data-resource-id', resourceId);
    wrapper.setAttribute(
      'data-resource-mime',
      mime ?? 'application/vnd.vegalite.v5+json',
    );
    wrapper.textContent = 'Loading chart…';
    container.appendChild(wrapper);
    return;
  }

  const wrapper = document.createElement('div');
  wrapper.className = 'output-vega';
  container.appendChild(wrapper);

  try {
    const spec = parseSpec(data);

    await ensureVega();

    const vegaEmbed = getVegaEmbed();
    if (!vegaEmbed) {
      throw new Error('vegaEmbed failed to initialize');
    }

    // ast:true activates the bundled vega-interpreter so Vega
    // doesn't need eval()/new Function() for expressions.
    await vegaEmbed(wrapper, spec, {
      ast: true,
      actions: {
        export: true,
        source: false,
        compiled: false,
      },
    });
  } catch (err: unknown) {
    wrapper.textContent = `Vega-Lite rendering error: ${
      err instanceof Error ? err.message : String(err)
    }`;
  }
}
