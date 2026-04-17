/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import hljs from 'highlight.js/lib/core';
import json from 'highlight.js/lib/languages/json';

hljs.registerLanguage('json', json);

/**
 * Renders JSON data with syntax highlighting into a DOM container.
 *
 * Accepts both string and pre-parsed object data. The output is
 * pretty-printed with two-space indentation and highlighted using
 * highlight.js. Wraps the result in a `<div class="output-json">`.
 *
 * @param data - The JSON data to render (string or object).
 * @param container - The DOM element to append to.
 */
export function renderJson(data: unknown, container: HTMLElement): void {
  const wrapper = document.createElement('div');
  wrapper.className = 'output-json';

  const raw = typeof data === 'string' ? data : JSON.stringify(data, null, 2);

  const pre = document.createElement('pre');
  const code = document.createElement('code');
  code.className = 'language-json';

  const result = hljs.highlight(raw, { language: 'json' });
  code.innerHTML = result.value;

  pre.appendChild(code);
  wrapper.appendChild(pre);
  container.appendChild(wrapper);
}
