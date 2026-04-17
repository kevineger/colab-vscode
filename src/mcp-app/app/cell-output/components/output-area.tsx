/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import DOMPurify from "dompurify";
import { useRef, useEffect } from "preact/hooks";
import type { OutputItem } from "../../../server/types.js";
import { renderError } from "../renderers/error-renderer";
import { renderMimeBundle } from "../renderers/mime-registry";
import { renderPlotly } from "../renderers/plotly-renderer";
import { renderText } from "../renderers/text-renderer";
import { renderVega, VEGA_MIMES } from "../renderers/vega-renderer";

/**
 * Callback that fetches a stashed resource by ID.
 *
 * Returns `{ mime, data }` on success, or `undefined` if the
 * resource is not found.
 */
export type FetchResourceFn = (
  resourceId: string,
) => Promise<{ mime: string; data: string } | undefined>;

interface OutputAreaProps {
  outputs: OutputItem[];
  /** If provided, resource markers are resolved after render. */
  fetchResource?: FetchResourceFn;
}

/**
 * Renders a list of Jupyter output items by dispatching each to the
 * appropriate MIME renderer.
 *
 * After the initial render, any `__mcp_resource__` placeholders are
 * resolved by calling {@link fetchResource} and replacing the
 * placeholder DOM with the actual image.
 *
 * @param root0 - The component props containing the output
 * items and optional fetchResource callback.
 * @returns The rendered output area component.
 */
export function OutputArea({ outputs, fetchResource }: OutputAreaProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  // Phase 1: render outputs (placeholders for stashed resources)
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    el.innerHTML = "";

    for (const output of outputs) {
      switch (output.output_type) {
        case "stream":
          if (typeof output.text === "string") {
            renderText(output.text, el);
          }
          break;
        case "display_data":
        case "execute_result":
          if (output.data) {
            renderMimeBundle(output.data, el);
          }
          break;
        case "error":
          renderError(
            output.ename ?? "Error",
            output.evalue ?? "",
            output.traceback ?? [],
            el,
          );
          break;
      }
    }
  }, [outputs]);

  // Phase 2: resolve resource placeholders
  useEffect(() => {
    const el = containerRef.current;
    if (!el || !fetchResource) return;

    const placeholders = el.querySelectorAll<HTMLElement>("[data-resource-id]");
    if (placeholders.length === 0) return;

    // Track whether the component is still mounted
    let cancelled = false;

    for (const placeholder of placeholders) {
      const resourceId = placeholder.getAttribute("data-resource-id");
      const mime = placeholder.getAttribute("data-resource-mime");
      if (!resourceId || !mime) continue;

      fetchResource(resourceId)
        .then((result) => {
          if (cancelled || !result) return;
          void resolveResourcePlaceholder(
            placeholder,
            result.mime,
            result.data,
          );
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          placeholder.textContent = `Failed to load resource: ${
            err instanceof Error ? err.message : String(err)
          }`;
        });
    }

    return () => {
      cancelled = true;
    };
  }, [outputs, fetchResource]);

  return <div ref={containerRef} className="output-area" />;
}

/**
 * Set of Vega-Lite MIME types for fast lookup.
 */
const VEGA_MIME_SET: ReadonlySet<string> = new Set<string>(VEGA_MIMES);

/**
 * Replaces a resource placeholder element with the actual content.
 *
 * Dispatches to the appropriate renderer based on MIME type:
 * - Images are rendered inline as `<img>` or sanitized SVG.
 * - Plotly specs are rendered via the Plotly CDN renderer.
 * - Vega-Lite specs are rendered via the Vega CDN renderer.
 *
 * @param placeholder - The DOM element to replace.
 * @param mime - The resource MIME type.
 * @param data - The resource data (base64 for images, JSON string
 * for Plotly/Vega).
 */
async function resolveResourcePlaceholder(
  placeholder: HTMLElement,
  mime: string,
  data: string,
): Promise<void> {
  placeholder.textContent = "";
  placeholder.removeAttribute("data-resource-id");
  placeholder.removeAttribute("data-resource-mime");

  if (mime === "application/vnd.plotly.v1+json") {
    await renderPlotly(JSON.parse(data), placeholder);
    return;
  }

  if (VEGA_MIME_SET.has(mime)) {
    await renderVega(JSON.parse(data), placeholder, mime);
    return;
  }

  // Default: image rendering.
  if (mime === "image/svg+xml") {
    placeholder.innerHTML = DOMPurify.sanitize(data, {
      USE_PROFILES: { svg: true },
    });
  } else {
    const img = document.createElement("img");
    img.src = `data:${mime};base64,${data}`;
    img.alt = "Cell output image";
    img.style.maxWidth = "100%";
    placeholder.appendChild(img);
  }
}
