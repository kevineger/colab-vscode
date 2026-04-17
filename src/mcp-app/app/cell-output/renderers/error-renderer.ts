/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { AnsiUp } from 'ansi_up';

const ansiUp = new AnsiUp();

/**
 * Renders a Python error traceback with ANSI color support.
 *
 * @param ename - The error class name.
 * @param evalue - The error message.
 * @param traceback - The traceback lines.
 * @param container - The DOM element to append to.
 */
export function renderError(
  ename: string,
  evalue: string,
  traceback: string[],
  container: HTMLElement,
): void {
  const wrapper = document.createElement('div');
  wrapper.className = 'output-error';
  const pre = document.createElement('pre');
  pre.className = 'error-traceback';
  const tracebackHtml = traceback
    .map((line) => ansiUp.ansi_to_html(line))
    .join('\n');
  pre.innerHTML = tracebackHtml || `${ename}: ${evalue}`;
  wrapper.appendChild(pre);
  container.appendChild(wrapper);
}
