/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import DOMPurify from 'dompurify';
import { RESOURCE_MARKER } from '../../../server/types.js';

/**
 * Renders an image from base64 data or an SVG string.
 *
 * @param data - The base64-encoded image data or SVG string.
 * @param mime - The image MIME type.
 * @param container - The DOM element to append to.
 */
export function renderImage(
  data: string,
  mime: string,
  container: HTMLElement,
): void {
  const wrapper = document.createElement('div');
  wrapper.className = 'output-image';

  if (data.startsWith(RESOURCE_MARKER)) {
    const resourceId = data.slice(RESOURCE_MARKER.length);
    wrapper.setAttribute('data-resource-id', resourceId);
    wrapper.setAttribute('data-resource-mime', mime);
    wrapper.textContent = 'Loading image…';
    container.appendChild(wrapper);
    return;
  }

  if (mime === 'image/svg+xml') {
    wrapper.innerHTML = DOMPurify.sanitize(data, {
      USE_PROFILES: { svg: true },
    });
  } else {
    const img = document.createElement('img');
    img.src = `data:${mime};base64,${data}`;
    img.alt = 'Cell output image';
    img.style.maxWidth = '100%';
    wrapper.appendChild(img);
  }

  container.appendChild(wrapper);
}
