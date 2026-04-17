/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import DOMPurify from 'dompurify';

/**
 * Renders sanitized HTML output.
 *
 * @param html - The raw HTML string to sanitize and render.
 * @param container - The DOM element to append to.
 */
export function renderHtml(html: string, container: HTMLElement): void {
  const wrapper = document.createElement('div');
  wrapper.className = 'output-html';
  wrapper.innerHTML = DOMPurify.sanitize(html, {
    USE_PROFILES: { html: true },
    ADD_ATTR: ['style', 'class', 'colspan', 'rowspan'],
    ADD_TAGS: ['style'],
  });
  container.appendChild(wrapper);
}
