/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { RESOURCE_MARKER } from '../../../server/types.js';
import { loadScript } from './cdn-loader';

const PLOTLY_CDN_URL = 'https://cdn.plot.ly/plotly-2.35.2.min.js';

/**
 * Minimal type for the global Plotly API surface used by the renderer.
 */
interface PlotlyAPI {
  /** Creates a new Plotly chart in the given element. */
  newPlot(
    el: HTMLElement,
    data: object[],
    layout?: object,
    config?: object,
  ): Promise<void>;
}

/** Augments the global window with the optional Plotly global. */
declare global {
  /** Plotly.js global injected by CDN script. */
  var Plotly: PlotlyAPI | undefined;
}

/** Cached promise for the Plotly library load. */
let plotlyLoadPromise: Promise<void> | undefined;

/**
 * Ensures the Plotly library is loaded, using the global if already
 * present.
 *
 * @returns A promise that resolves when Plotly is available.
 */
function ensurePlotly(): Promise<void> {
  if (getPlotly()) return Promise.resolve();
  if (plotlyLoadPromise) return plotlyLoadPromise;
  plotlyLoadPromise = loadScript(PLOTLY_CDN_URL);
  return plotlyLoadPromise;
}

/**
 * Returns the global Plotly API if available.
 *
 * @returns The Plotly API object, or undefined.
 */
function getPlotly(): PlotlyAPI | undefined {
  if (
    globalThis.Plotly !== undefined &&
    typeof globalThis.Plotly === 'object' &&
    'newPlot' in globalThis.Plotly
  ) {
    return globalThis.Plotly;
  }
  return undefined;
}

/**
 * Shape of a parsed Plotly JSON spec.
 */
interface PlotlySpec {
  /** The data traces. */
  data?: object[];
  /** The layout configuration. */
  layout?: object;
}

/**
 * Parses a Plotly spec from unknown data.
 *
 * Handles both string (JSON) and pre-parsed object inputs.
 *
 * @param data - The Plotly spec data.
 * @returns The parsed spec object.
 */
function parseSpec(data: unknown): PlotlySpec {
  if (typeof data === 'string') {
    return JSON.parse(data) as PlotlySpec;
  }
  if (typeof data === 'object' && data !== null) {
    return data as PlotlySpec;
  }
  throw new Error('Invalid Plotly spec: expected string or object');
}

/**
 * Renders a Plotly chart into the given container.
 *
 * Loads the Plotly library from CDN on first use (cached for
 * subsequent calls). If the CDN load fails, a text error message
 * is shown instead.
 *
 * @param data - The Plotly JSON spec (string or object).
 * @param container - The DOM element to render into.
 */
export async function renderPlotly(
  data: unknown,
  container: HTMLElement,
): Promise<void> {
  // Handle resource marker placeholders.
  if (typeof data === 'string' && data.startsWith(RESOURCE_MARKER)) {
    const resourceId = data.slice(RESOURCE_MARKER.length);
    const wrapper = document.createElement('div');
    wrapper.className = 'output-plotly';
    wrapper.setAttribute('data-resource-id', resourceId);
    wrapper.setAttribute(
      'data-resource-mime',
      'application/vnd.plotly.v1+json',
    );
    wrapper.textContent = 'Loading chart…';
    container.appendChild(wrapper);
    return;
  }

  const wrapper = document.createElement('div');
  wrapper.className = 'output-plotly';
  container.appendChild(wrapper);

  try {
    const spec = parseSpec(data);
    const plotData = Array.isArray(spec.data) ? spec.data : [];
    const layout = spec.layout ?? {};
    const config = { autosize: true, responsive: true };

    await ensurePlotly();

    const plotly = getPlotly();
    if (!plotly) {
      throw new Error('Plotly library failed to initialize');
    }

    await plotly.newPlot(wrapper, plotData, layout, config);
  } catch (err: unknown) {
    wrapper.textContent = `Plotly rendering error: ${
      err instanceof Error ? err.message : String(err)
    }`;
  }
}
