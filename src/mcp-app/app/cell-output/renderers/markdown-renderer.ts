/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import DOMPurify from 'dompurify';
import { marked } from 'marked';

// Configure marked for GitHub Flavored Markdown.
marked.use({ gfm: true, breaks: false });

/**
 * Renders a Markdown string into a DOM container.
 *
 * Parses the input with `marked` (GFM enabled), sanitizes the
 * resulting HTML with DOMPurify, and appends it wrapped in a
 * `<div class="output-markdown">`.
 *
 * @param markdown - The raw Markdown string to render.
 * @param container - The DOM element to append to.
 */
export function renderMarkdown(markdown: string, container: HTMLElement): void {
  const wrapper = document.createElement('div');
  wrapper.className = 'output-markdown';

  const html = marked.parse(markdown, { async: false });
  wrapper.innerHTML = DOMPurify.sanitize(html, {
    USE_PROFILES: { html: true },
    ADD_ATTR: ['class'],
  });

  container.appendChild(wrapper);
}
