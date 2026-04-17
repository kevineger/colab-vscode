/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { IMAGE_MIMES, MIME_PRIORITY } from '../../../server/mime-types';
import { renderHtml } from './html-renderer';
import { renderImage } from './image-renderer';
import { renderJson } from './json-renderer';
import { renderLatex } from './latex-renderer';
import { renderMarkdown } from './markdown-renderer';
import { renderPlotly } from './plotly-renderer';
import { renderText } from './text-renderer';
import { renderVega, VEGA_MIMES } from './vega-renderer';

/**
 * A function that renders MIME data into a DOM container.
 *
 * @param data - The raw MIME payload (string, object, etc.).
 * @param container - The DOM element to append rendered content to.
 * @param mime - The MIME type being rendered.
 */
export type MimeRenderer = (
  data: unknown,
  container: HTMLElement,
  mime: string,
) => void | Promise<void>;

/** Internal registry mapping MIME types to their renderer functions. */
const registry = new Map<string, MimeRenderer>();

/**
 * Registers a renderer for a given MIME type.
 *
 * If a renderer is already registered for the MIME type, it is replaced.
 *
 * @param mime - The MIME type to handle (e.g. `"text/markdown"`).
 * @param renderer - The function that renders data of this type.
 */
export function registerRenderer(mime: string, renderer: MimeRenderer): void {
  registry.set(mime, renderer);
}

/**
 * Renders a MIME bundle by selecting the richest available renderer.
 *
 * Iterates through {@link MIME_PRIORITY} and calls the first registered
 * renderer whose MIME type is present in the bundle. Falls back to
 * `text/plain` if no priority match is found.
 *
 * @param data - The MIME bundle to render.
 * @param container - The DOM element to append to.
 * @returns Whether a renderer was found for the bundle.
 */
export function renderMimeBundle(
  data: Record<string, unknown>,
  container: HTMLElement,
): boolean {
  for (const mime of MIME_PRIORITY) {
    const value = data[mime];
    if (value === undefined || value === null) continue;

    const renderer = registry.get(mime);
    if (renderer) {
      void renderer(value, container, mime);
      return true;
    }
  }

  // Fallback: render text/plain even if not matched via priority.
  const plain = data['text/plain'];
  if (typeof plain === 'string') {
    renderText(plain, container);
    return true;
  }
  return false;
}

// ── Built-in renderer registrations ──────────────────────────────

// Register image renderers for all supported image MIME types.
for (const mime of IMAGE_MIMES) {
  registerRenderer(mime, (data, container, m) => {
    if (typeof data === 'string') {
      renderImage(data, m, container);
    }
  });
}

// Register HTML renderer.
registerRenderer('text/html', (data, container) => {
  if (typeof data === 'string') {
    renderHtml(data, container);
  }
});

// Register JSON renderer.
registerRenderer('application/json', (data, container) => {
  renderJson(data, container);
});

// Register LaTeX renderer.
registerRenderer('text/latex', (data, container) => {
  if (typeof data === 'string') {
    renderLatex(data, container);
  }
});

// Register Markdown renderer.
registerRenderer('text/markdown', (data, container) => {
  if (typeof data === 'string') {
    renderMarkdown(data, container);
  }
});

// Register plain text renderer.
registerRenderer('text/plain', (data, container) => {
  if (typeof data === 'string') {
    renderText(data, container);
  }
});

// Register Plotly renderer.
registerRenderer('application/vnd.plotly.v1+json', (data, container) =>
  renderPlotly(data, container),
);

// Register Vega-Lite renderers.
for (const mime of VEGA_MIMES) {
  registerRenderer(mime, (data, container, m) =>
    renderVega(data, container, m),
  );
}
