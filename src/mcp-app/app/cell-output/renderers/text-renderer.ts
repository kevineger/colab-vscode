/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { AnsiUp } from 'ansi_up';

const ansiUp = new AnsiUp();

/**
 * Renders plain text output with ANSI escape code support.
 *
 * @param text - The plain text to render.
 * @param container - The DOM element to append to.
 */
export function renderText(text: string, container: HTMLElement): void {
  const pre = document.createElement('pre');
  pre.className = 'output-text';
  pre.innerHTML = ansiUp.ansi_to_html(text);
  container.appendChild(pre);
}
