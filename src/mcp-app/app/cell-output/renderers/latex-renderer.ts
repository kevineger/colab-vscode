/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import katex from 'katex';
import 'katex/dist/katex.min.css';

/**
 * Renders a LaTeX string into a DOM container using KaTeX.
 *
 * Wraps the output in a `<div class="output-latex">`. If KaTeX fails
 * to parse the input, the raw LaTeX source is displayed in a
 * `<pre>` element as a fallback.
 *
 * @param latex - The raw LaTeX string to render.
 * @param container - The DOM element to append to.
 */
export function renderLatex(latex: string, container: HTMLElement): void {
  const wrapper = document.createElement('div');
  wrapper.className = 'output-latex';

  try {
    katex.render(latex, wrapper, {
      throwOnError: false,
      displayMode: true,
      output: 'htmlAndMathml',
    });
  } catch {
    const pre = document.createElement('pre');
    pre.className = 'output-text';
    pre.textContent = latex;
    wrapper.appendChild(pre);
  }

  container.appendChild(wrapper);
}
