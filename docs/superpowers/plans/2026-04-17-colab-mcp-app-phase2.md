# Colab MCP App — Phase 2 Implementation Plan

> **Status: COMPLETED.** Phase 2 was implemented on branch `keger/mcp-app-phase1` (same branch as Phase 1). All renderers delivered; streaming was deferred due to MCP Apps spec limitations (`notifications/progress` only carries `number` + `string`, not structured data). The task-by-task steps below reflect the original plan — the actual implementation required additional work (kernel preamble, CSP constraints, vega-interpreter). See the design spec for the authoritative architecture.

**Goal:** Add rich rendering (Markdown, KaTeX, Plotly, Vega-Lite) and streaming cell output to the Colab MCP App.

**Architecture:** Phase 2 extends the existing renderer system with four new MIME type renderers. The renderer dispatch is refactored from a hardcoded if/else chain to a pluggable registry map. Plotly and Vega-Lite are loaded from CDN (too large to inline in the single-file HTML bundle). Streaming cell output uses MCP progress notifications to forward IOPub messages incrementally, with the UI progressively appending outputs.

**Tech Stack:** `marked` (Markdown), `katex` (LaTeX), Plotly.js via CDN, vega-embed via CDN, MCP SDK progress notifications.

**Spec:** `docs/superpowers/specs/2026-04-15-colab-mcp-app-design.md` (Phase 2 section)

---

## File Structure

```
src/mcp-app/
  server/
    mime-types.ts                      # MODIFY: add new MIME types to priority + stashable
    display-cell.ts                    # MODIFY: add streaming support via progress notifications

  app/cell-output/
    renderers/
      mime-registry.ts                 # REWRITE: pluggable registry map instead of if/else
      markdown-renderer.ts             # NEW: text/markdown via marked
      latex-renderer.ts                # NEW: text/latex via KaTeX
      plotly-renderer.ts               # NEW: application/vnd.plotly.v1+json via CDN plotly.js
      vega-renderer.ts                 # NEW: application/vnd.vegalite.v*+json via CDN vega-embed
      json-renderer.ts                 # NEW: application/json fallback (pretty-printed)
    components/
      output-area.tsx                  # MODIFY: handle non-image stashed resources (Plotly JSON)
    hooks/
      use-mcp-app.ts                   # MODIFY: handle streaming progress notifications
    styles.css                         # MODIFY: add CSS for new output types
```

---

## Task 1: Refactor Renderer Registry to Pluggable Map

**Files:**

- Rewrite: `src/mcp-app/app/cell-output/renderers/mime-registry.ts`
- Modify: `src/mcp-app/server/mime-types.ts`

The current registry is a hardcoded if/else chain. Adding 5 new renderers would make it unwieldy. Refactor to a `Map<string, MimeRenderer>` where each renderer registers itself.

- [ ] **Step 1.1: Define the MimeRenderer type and create the registry map**

In `src/mcp-app/app/cell-output/renderers/mime-registry.ts`:

```typescript
/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { MIME_PRIORITY } from "../../../server/mime-types.js";
import { renderText } from "./text-renderer";
import { renderHtml } from "./html-renderer";
import { renderImage } from "./image-renderer";

/**
 * A function that renders a single MIME type's data into a DOM element.
 *
 * @param data - The raw data for this MIME type (string, object, etc.).
 * @param container - The DOM element to render into.
 * @param mime - The MIME type string (useful for image/* variants).
 */
export type MimeRenderer = (
  data: unknown,
  container: HTMLElement,
  mime: string,
) => void;

/**
 * Registry mapping MIME type strings to their renderer functions.
 *
 * Renderers are tried in {@link MIME_PRIORITY} order. The first MIME
 * type present in the data bundle that has a registered renderer wins.
 */
const registry = new Map<string, MimeRenderer>();

/**
 * Registers a renderer for a MIME type.
 *
 * @param mime - The MIME type to handle.
 * @param renderer - The rendering function.
 */
export function registerRenderer(mime: string, renderer: MimeRenderer): void {
  registry.set(mime, renderer);
}

/**
 * Renders a MIME bundle by selecting the richest available renderer.
 *
 * Iterates through MIME types in priority order and renders the
 * first one that has both a registered renderer and data.
 *
 * @param data - The MIME bundle (type → value).
 * @param container - The DOM element to render into.
 * @returns `true` if a renderer was found, `false` otherwise.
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
      renderer(value, container, mime);
      return true;
    }
  }

  // Fallback: try text/plain even if not in priority list
  const plain = data["text/plain"];
  if (typeof plain === "string") {
    renderText(plain, container);
    return true;
  }

  return false;
}

// ── Built-in renderer registrations ────────────────────────────

// Image types
for (const mime of [
  "image/svg+xml",
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
]) {
  registerRenderer(mime, (data, container, m) => {
    if (typeof data === "string") renderImage(data, m, container);
  });
}

// HTML
registerRenderer("text/html", (data, container) => {
  if (typeof data === "string") renderHtml(data, container);
});

// Plain text
registerRenderer("text/plain", (data, container) => {
  if (typeof data === "string") renderText(data, container);
});
```

- [ ] **Step 1.2: Update MIME_PRIORITY in mime-types.ts**

Add the new MIME types that Phase 2 will handle, in priority order (richest first):

```typescript
export const MIME_PRIORITY: readonly string[] = [
  "application/vnd.plotly.v1+json",
  "application/vnd.vegalite.v5+json",
  "application/vnd.vegalite.v4+json",
  "image/svg+xml",
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
  "text/html",
  "text/markdown",
  "text/latex",
  "application/json",
  "text/plain",
];
```

Also add Vega-Lite to `STASHABLE_MIMES`:

```typescript
export const STASHABLE_MIMES: ReadonlySet<string> = new Set([
  ...IMAGE_MIMES,
  "application/pdf",
  "application/vnd.plotly.v1+json",
  "application/vnd.vegalite.v5+json",
  "application/vnd.vegalite.v4+json",
]);
```

- [ ] **Step 1.3: Verify existing rendering still works**

```bash
cd src/mcp-app && npm run build:ui
npm run test:unit -- --grep "handleDisplayCell|renderMimeBundle"
```

Expected: Build succeeds, existing tests pass.

- [ ] **Step 1.4: Commit**

```bash
git add src/mcp-app/app/cell-output/renderers/mime-registry.ts src/mcp-app/server/mime-types.ts
git commit -m "refactor(mcp-app): replace if/else renderer dispatch with pluggable registry map"
```

---

## Task 2: Markdown Renderer

**Files:**

- Create: `src/mcp-app/app/cell-output/renderers/markdown-renderer.ts`
- Modify: `src/mcp-app/app/cell-output/renderers/mime-registry.ts` (register)
- Modify: `src/mcp-app/app/cell-output/styles.css` (add `.output-markdown`)
- Modify: `src/mcp-app/package.json` (add `marked`)

- [ ] **Step 2.1: Install marked**

```bash
cd src/mcp-app && npm install marked
```

- [ ] **Step 2.2: Create markdown-renderer.ts**

```typescript
/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import DOMPurify from "dompurify";
import { marked } from "marked";

// Configure marked for safe rendering (no raw HTML passthrough).
marked.setOptions({ async: false, gfm: true, breaks: false });

/**
 * Renders Markdown content as sanitized HTML.
 *
 * Uses `marked` for GFM-compatible parsing and `DOMPurify` for
 * sanitization to prevent XSS.
 *
 * @param markdown - The Markdown source string.
 * @param container - The DOM element to render into.
 */
export function renderMarkdown(markdown: string, container: HTMLElement): void {
  const wrapper = document.createElement("div");
  wrapper.className = "output-markdown";
  const html = marked.parse(markdown) as string;
  wrapper.innerHTML = DOMPurify.sanitize(html, {
    USE_PROFILES: { html: true },
    ADD_ATTR: ["class"],
  });
  container.appendChild(wrapper);
}
```

- [ ] **Step 2.3: Register in mime-registry.ts**

Add after the built-in registrations at the end of `mime-registry.ts`:

```typescript
import { renderMarkdown } from "./markdown-renderer";

// Markdown
registerRenderer("text/markdown", (data, container) => {
  if (typeof data === "string") renderMarkdown(data, container);
});
```

- [ ] **Step 2.4: Add CSS for markdown output**

Add to `styles.css`:

```css
/* ── Markdown output ─────────────────────────────────────────── */

.output-markdown {
  font-size: 14px;
  line-height: 1.6;
}

.output-markdown h1,
.output-markdown h2,
.output-markdown h3 {
  margin: 0.5em 0 0.25em;
}

.output-markdown p {
  margin: 0.25em 0;
}

.output-markdown code {
  font-family: var(--font-mono);
  background: var(--color-background-tertiary);
  padding: 1px 4px;
  border-radius: var(--border-radius-sm);
  font-size: 0.9em;
}

.output-markdown pre code {
  display: block;
  padding: 8px 12px;
  overflow-x: auto;
}

.output-markdown a {
  color: var(--color-text-info);
}

.output-markdown blockquote {
  border-left: 3px solid var(--color-border-primary);
  margin: 0.5em 0;
  padding: 0.25em 1em;
  color: var(--color-text-secondary);
}

.output-markdown ul,
.output-markdown ol {
  margin: 0.25em 0;
  padding-left: 1.5em;
}

.output-markdown table {
  border-collapse: collapse;
  margin: 0.5em 0;
}

.output-markdown th,
.output-markdown td {
  border: 1px solid var(--color-border-primary);
  padding: 4px 8px;
}

.output-markdown th {
  background: var(--color-background-secondary);
}
```

- [ ] **Step 2.5: Build and verify**

```bash
cd src/mcp-app && npm run build:ui
npm run lint
```

- [ ] **Step 2.6: Commit**

```bash
git add src/mcp-app/
git commit -m "feat(mcp-app): add Markdown renderer for text/markdown MIME type"
```

---

## Task 3: KaTeX LaTeX Renderer

**Files:**

- Create: `src/mcp-app/app/cell-output/renderers/latex-renderer.ts`
- Modify: `src/mcp-app/app/cell-output/renderers/mime-registry.ts` (register)
- Modify: `src/mcp-app/app/cell-output/styles.css`
- Modify: `src/mcp-app/package.json` (add `katex`)

- [ ] **Step 3.1: Install KaTeX**

```bash
cd src/mcp-app && npm install katex
```

- [ ] **Step 3.2: Create latex-renderer.ts**

```typescript
/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import katex from "katex";
import "katex/dist/katex.min.css";

/**
 * Renders LaTeX math expressions using KaTeX.
 *
 * Falls back to displaying the raw LaTeX source if parsing fails.
 *
 * @param latex - The LaTeX source string.
 * @param container - The DOM element to render into.
 */
export function renderLatex(latex: string, container: HTMLElement): void {
  const wrapper = document.createElement("div");
  wrapper.className = "output-latex";
  try {
    katex.render(latex, wrapper, {
      throwOnError: false,
      displayMode: true,
      output: "htmlAndMathml",
    });
  } catch {
    // Fallback: show raw LaTeX in a code block.
    const pre = document.createElement("pre");
    pre.textContent = latex;
    wrapper.appendChild(pre);
  }
  container.appendChild(wrapper);
}
```

- [ ] **Step 3.3: Register in mime-registry.ts**

```typescript
import { renderLatex } from "./latex-renderer";

// LaTeX
registerRenderer("text/latex", (data, container) => {
  if (typeof data === "string") renderLatex(data, container);
});
```

- [ ] **Step 3.4: Add CSS**

```css
/* ── LaTeX output ────────────────────────────────────────────── */

.output-latex {
  padding: 4px 0;
  overflow-x: auto;
}
```

- [ ] **Step 3.5: Build and verify**

```bash
cd src/mcp-app && npm run build:ui
npm run lint
```

Note: KaTeX CSS includes `@font-face` declarations. The `vite-plugin-singlefile` will inline these as base64 data URIs. This will increase the HTML bundle size by ~60-80KB. Verify the output size is acceptable.

- [ ] **Step 3.6: Commit**

```bash
git add src/mcp-app/
git commit -m "feat(mcp-app): add KaTeX renderer for text/latex MIME type"
```

---

## Task 4: JSON Renderer

**Files:**

- Create: `src/mcp-app/app/cell-output/renderers/json-renderer.ts`
- Modify: `src/mcp-app/app/cell-output/renderers/mime-registry.ts` (register)
- Modify: `src/mcp-app/app/cell-output/styles.css`

No new dependencies — uses `JSON.stringify` + `highlight.js` (already installed, add JSON language).

- [ ] **Step 4.1: Create json-renderer.ts**

```typescript
/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import hljs from "highlight.js/lib/core";
import json from "highlight.js/lib/languages/json";

hljs.registerLanguage("json", json);

/**
 * Renders JSON data as a syntax-highlighted, collapsible code block.
 *
 * Accepts both string and object data. Objects are pretty-printed
 * with 2-space indentation before highlighting.
 *
 * @param data - The JSON data (string or object).
 * @param container - The DOM element to render into.
 */
export function renderJson(data: unknown, container: HTMLElement): void {
  const text = typeof data === "string" ? data : JSON.stringify(data, null, 2);
  const wrapper = document.createElement("div");
  wrapper.className = "output-json";
  const pre = document.createElement("pre");
  const code = document.createElement("code");
  code.className = "language-json";
  code.textContent = text;
  hljs.highlightElement(code);
  pre.appendChild(code);
  wrapper.appendChild(pre);
  container.appendChild(wrapper);
}
```

- [ ] **Step 4.2: Register in mime-registry.ts**

```typescript
import { renderJson } from "./json-renderer";

// JSON
registerRenderer("application/json", (data, container) => {
  renderJson(data, container);
});
```

- [ ] **Step 4.3: Add CSS**

```css
/* ── JSON output ─────────────────────────────────────────────── */

.output-json pre {
  margin: 0;
  font-family: var(--font-mono);
  font-size: 12px;
  line-height: 1.5;
  overflow-x: auto;
  max-height: 400px;
  overflow-y: auto;
}
```

- [ ] **Step 4.4: Build and verify**

```bash
cd src/mcp-app && npm run build:ui
npm run lint
```

- [ ] **Step 4.5: Commit**

```bash
git add src/mcp-app/
git commit -m "feat(mcp-app): add JSON renderer for application/json MIME type"
```

---

## Task 5: Plotly Renderer (CDN-loaded)

**Files:**

- Create: `src/mcp-app/app/cell-output/renderers/plotly-renderer.ts`
- Modify: `src/mcp-app/app/cell-output/renderers/mime-registry.ts` (register)
- Modify: `src/mcp-app/app/cell-output/components/output-area.tsx` (handle Plotly stashed resources)
- Modify: `src/mcp-app/server/register.ts` (add CDN to CSP `resourceDomains`)
- Modify: `src/mcp-app/app/cell-output/styles.css`

Plotly.js is 353KB gzipped — far too large to inline. Load from CDN with CSP allowlisting.

- [ ] **Step 5.1: Create plotly-renderer.ts**

```typescript
/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

/** CDN URL for Plotly.js basic distribution. */
const PLOTLY_CDN = "https://cdn.plot.ly/plotly-2.35.2.min.js";

/** Cached promise for the Plotly library load. */
let plotlyPromise: Promise<void> | null = null;

/**
 * Lazily loads Plotly.js from CDN.
 *
 * The script is loaded once and cached. Subsequent calls return the
 * same promise. The global `Plotly` object is available after resolution.
 *
 * @returns A promise that resolves when Plotly is ready.
 */
function ensurePlotly(): Promise<void> {
  if (plotlyPromise) return plotlyPromise;
  // Check if already loaded (e.g. by another cell's HTML output).
  if ("Plotly" in window) {
    plotlyPromise = Promise.resolve();
    return plotlyPromise;
  }
  plotlyPromise = new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = PLOTLY_CDN;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () =>
      reject(new Error("Failed to load Plotly.js from CDN"));
    document.head.appendChild(script);
  });
  return plotlyPromise;
}

/**
 * Renders a Plotly chart from a Vega-like JSON spec.
 *
 * The expected data shape matches Plotly's `newPlot` API:
 * `{ data: Plotly.Data[], layout?: Partial<Plotly.Layout> }`.
 *
 * Falls back to a JSON dump if Plotly fails to load or the spec
 * is malformed.
 *
 * @param spec - The Plotly JSON spec (object or JSON string).
 * @param container - The DOM element to render into.
 */
export async function renderPlotly(
  spec: unknown,
  container: HTMLElement,
): Promise<void> {
  const wrapper = document.createElement("div");
  wrapper.className = "output-plotly";
  container.appendChild(wrapper);

  const parsed =
    typeof spec === "string"
      ? (JSON.parse(spec) as Record<string, unknown>)
      : (spec as Record<string, unknown>);

  const data = (parsed.data ?? []) as object[];
  const layout = {
    ...((parsed.layout as object) ?? {}),
    autosize: true,
    margin: { l: 50, r: 30, t: 40, b: 40 },
  };
  const config = { responsive: true, displayModeBar: true };

  try {
    await ensurePlotly();
    const Plotly = (window as Record<string, unknown>).Plotly as {
      newPlot: (
        el: HTMLElement,
        data: object[],
        layout: object,
        config: object,
      ) => Promise<void>;
    };
    await Plotly.newPlot(wrapper, data, layout, config);
  } catch (err) {
    wrapper.textContent = `Plotly rendering failed: ${
      err instanceof Error ? err.message : String(err)
    }`;
  }
}
```

- [ ] **Step 5.2: Register in mime-registry.ts**

Since `renderPlotly` is async (CDN loading), the registry needs a small adaptation. Change the `MimeRenderer` type to allow async renderers:

Update the type in `mime-registry.ts`:

```typescript
export type MimeRenderer = (
  data: unknown,
  container: HTMLElement,
  mime: string,
) => void | Promise<void>;
```

Then register:

```typescript
import { renderPlotly } from "./plotly-renderer";

// Plotly
registerRenderer("application/vnd.plotly.v1+json", (data, container) =>
  renderPlotly(data, container),
);
```

- [ ] **Step 5.3: Add CSP allowlisting for CDN**

In `src/mcp-app/server/register.ts`, update the resource registration to include CSP metadata:

```typescript
server.registerResource(
  "Cell Output View",
  CELL_OUTPUT_URI,
  {
    description: "...",
    mimeType: RESOURCE_MIME_TYPE,
    _meta: {
      ui: {
        csp: {
          resourceDomains: ["https://cdn.plot.ly", "https://cdn.jsdelivr.net"],
        },
      },
    },
  },
  // ... handler
);
```

Note: `resourceDomains` allows `<script src>` loading. Check if the host (VS Code) honors this CSP declaration. If not, the CDN script may be blocked. The fallback is the JSON dump in the catch block.

- [ ] **Step 5.4: Update output-area.tsx to resolve Plotly stashed resources**

The `resolveImagePlaceholder` function in `output-area.tsx` currently only handles images. Rename it to `resolveResourcePlaceholder` and add Plotly handling:

```typescript
function resolveResourcePlaceholder(
  placeholder: HTMLElement,
  mime: string,
  data: string,
): void {
  placeholder.textContent = "";
  placeholder.removeAttribute("data-resource-id");
  placeholder.removeAttribute("data-resource-mime");

  if (mime === "image/svg+xml") {
    placeholder.innerHTML = DOMPurify.sanitize(data, {
      USE_PROFILES: { svg: true },
    });
  } else if (mime === "application/vnd.plotly.v1+json") {
    // Plotly JSON — render the chart
    renderPlotly(JSON.parse(data), placeholder).catch((err: unknown) => {
      placeholder.textContent = `Failed to render Plotly chart: ${
        err instanceof Error ? err.message : String(err)
      }`;
    });
  } else {
    // Raster image
    const img = document.createElement("img");
    img.src = `data:${mime};base64,${data}`;
    img.alt = "Cell output image";
    img.style.maxWidth = "100%";
    placeholder.appendChild(img);
  }
}
```

- [ ] **Step 5.5: Add CSS**

```css
/* ── Plotly output ───────────────────────────────────────────── */

.output-plotly {
  width: 100%;
  min-height: 300px;
}
```

- [ ] **Step 5.6: Build and verify**

```bash
cd src/mcp-app && npm run build:ui
npm run lint
npm run test:unit
```

- [ ] **Step 5.7: Commit**

```bash
git add src/mcp-app/
git commit -m "feat(mcp-app): add Plotly renderer with CDN loading and CSP allowlisting"
```

---

## Task 6: Vega-Lite Renderer (CDN-loaded)

**Files:**

- Create: `src/mcp-app/app/cell-output/renderers/vega-renderer.ts`
- Modify: `src/mcp-app/app/cell-output/renderers/mime-registry.ts` (register)
- Modify: `src/mcp-app/app/cell-output/components/output-area.tsx` (handle Vega stashed resources)
- Modify: `src/mcp-app/app/cell-output/styles.css`

Same CDN-loading pattern as Plotly. Uses `vega-embed` which pulls in `vega` and `vega-lite` from CDN.

- [ ] **Step 6.1: Create vega-renderer.ts**

```typescript
/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

/** CDN URL for vega-embed (includes vega + vega-lite). */
const VEGA_EMBED_CDN =
  "https://cdn.jsdelivr.net/npm/vega-embed@7/build/vega-embed.min.js";

/** Additional CDN URLs loaded as prerequisites for vega-embed. */
const VEGA_CDN = "https://cdn.jsdelivr.net/npm/vega@6/build/vega.min.js";
const VEGA_LITE_CDN =
  "https://cdn.jsdelivr.net/npm/vega-lite@6/build/vega-lite.min.js";

let vegaPromise: Promise<void> | null = null;

/**
 * Loads a script from a URL and appends it to the document head.
 *
 * @param src - The script URL.
 * @returns A promise that resolves when the script has loaded.
 */
function loadScript(src: string): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = src;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error(`Failed to load script: ${src}`));
    document.head.appendChild(script);
  });
}

/**
 * Lazily loads vega-embed and its dependencies from CDN.
 *
 * @returns A promise that resolves when vega-embed is ready.
 */
function ensureVega(): Promise<void> {
  if (vegaPromise) return vegaPromise;
  if ("vegaEmbed" in window) {
    vegaPromise = Promise.resolve();
    return vegaPromise;
  }
  vegaPromise = (async () => {
    // vega and vega-lite must load before vega-embed
    await loadScript(VEGA_CDN);
    await loadScript(VEGA_LITE_CDN);
    await loadScript(VEGA_EMBED_CDN);
  })();
  return vegaPromise;
}

/**
 * Renders a Vega-Lite chart from a JSON spec using vega-embed.
 *
 * Falls back to a JSON dump if the CDN fails to load.
 *
 * @param spec - The Vega-Lite JSON spec (object or JSON string).
 * @param container - The DOM element to render into.
 */
export async function renderVega(
  spec: unknown,
  container: HTMLElement,
): Promise<void> {
  const wrapper = document.createElement("div");
  wrapper.className = "output-vega";
  container.appendChild(wrapper);

  const parsed = typeof spec === "string" ? JSON.parse(spec) : spec;

  try {
    await ensureVega();
    const vegaEmbed = (window as Record<string, unknown>).vegaEmbed as (
      el: HTMLElement,
      spec: unknown,
      opts: object,
    ) => Promise<void>;
    await vegaEmbed(wrapper, parsed, {
      actions: { export: true, source: false, compiled: false },
      theme: "default",
    });
  } catch (err) {
    wrapper.textContent = `Vega rendering failed: ${
      err instanceof Error ? err.message : String(err)
    }`;
  }
}
```

- [ ] **Step 6.2: Register in mime-registry.ts**

```typescript
import { renderVega } from "./vega-renderer";

// Vega-Lite v4 and v5
registerRenderer("application/vnd.vegalite.v5+json", (data, container) =>
  renderVega(data, container),
);
registerRenderer("application/vnd.vegalite.v4+json", (data, container) =>
  renderVega(data, container),
);
```

- [ ] **Step 6.3: Update output-area.tsx for Vega stashed resources**

Add Vega MIME types to `resolveResourcePlaceholder`:

```typescript
  } else if (
    mime === 'application/vnd.vegalite.v5+json' ||
    mime === 'application/vnd.vegalite.v4+json'
  ) {
    renderVega(JSON.parse(data), placeholder).catch((err: unknown) => {
      placeholder.textContent = `Failed to render Vega chart: ${
        err instanceof Error ? err.message : String(err)
      }`;
    });
  } else {
```

- [ ] **Step 6.4: Add CSS**

```css
/* ── Vega output ─────────────────────────────────────────────── */

.output-vega {
  width: 100%;
  min-height: 200px;
}

.output-vega .vega-embed {
  width: 100%;
}
```

- [ ] **Step 6.5: Build and verify**

```bash
cd src/mcp-app && npm run build:ui
npm run lint
npm run test:unit
```

- [ ] **Step 6.6: Commit**

```bash
git add src/mcp-app/
git commit -m "feat(mcp-app): add Vega-Lite renderer with CDN loading for Altair chart support"
```

---

## Task 7: Streaming Cell Output

**Files:**

- Modify: `src/mcp-app/server/display-cell.ts` (add progress notifications)
- Modify: `src/mcp-app/server/kernel-session.ts` (add progress token support)
- Modify: `src/mcp-app/app/cell-output/hooks/use-mcp-app.ts` (handle progress notifications)
- Modify: `src/mcp-app/app/cell-output/components/output-area.tsx` (incremental rendering)
- Modify: `src/mcp-app/server/types.ts` (add progress data type)

Streaming uses the MCP SDK's progress notification mechanism. The server sends `notifications/progress` messages during execution, each containing the latest output items. The UI appends them incrementally.

**Important:** This task is more architectural than the previous ones. The key insight is that `@jupyterlab/services` already delivers IOPub messages one-by-one via the `onIOPub` callback. We just need to forward them as progress notifications.

However, MCP SDK progress notifications require a `progressToken` in the original tool call. The MCP host (VS Code) must set this. If it doesn't, we fall back to the current batch behavior. This makes streaming opt-in and backward-compatible.

- [ ] **Step 7.1: Add streaming output type**

Add to `src/mcp-app/server/types.ts`:

```typescript
/**
 * A progress notification payload sent during streaming execution.
 *
 * Contains a single new output item to append to the cell's output
 * list. The UI builds up the output incrementally from these
 * notifications.
 */
export interface CellOutputProgress {
  /** The new output item to append. */
  output: OutputItem;
  /** The cell ID (assigned when execution starts). */
  cellId: string;
}
```

- [ ] **Step 7.2: Add progress notification support to display-cell.ts**

Modify `handleDisplayCell` to accept an optional `sendProgress` callback. When provided, each IOPub output is forwarded immediately as well as collected:

```typescript
/** Optional callback to send streaming progress notifications. */
export type ProgressSender = (data: CellOutputProgress) => void;

export async function handleDisplayCell(
  params: { code: string },
  state: SessionState,
  sendProgress?: ProgressSender,
): Promise<DisplayCellResult> {
  // ... existing setup ...

  // Pre-allocate a cellId for progress notifications.
  const cellId = generateCellId();

  await state.kernel.execute(params.code, (msg) => {
    const prevLength = outputs.length;
    collectIOPubOutputs(msg, outputs, collector);

    // If a new output was collected and we have a progress sender,
    // forward it immediately.
    if (sendProgress && outputs.length > prevLength) {
      const newOutput = outputs[outputs.length - 1];
      sendProgress({ output: newOutput, cellId });
    }
  });

  // ... rest of the function, using the pre-allocated cellId ...
}
```

Note: `generateCellId()` needs to be extracted from `CellHistory` and made available. Add it to `types.ts` as an exported function or import from `cell-history.ts`.

- [ ] **Step 7.3: Wire progress into register.ts**

In `register.ts`, when registering `colab_display_cell`, pass a `sendProgress` that uses the MCP SDK's server notification mechanism:

```typescript
async (
  { code }: { code: string },
  extra: { sendNotification?: (method: string, params: unknown) => void },
) => {
  const sendProgress = extra.sendNotification
    ? (data: CellOutputProgress) => {
        extra.sendNotification!("notifications/progress", {
          progressToken: extra.meta?.progressToken,
          progress: data,
        });
      }
    : undefined;
  return handleDisplayCell({ code }, state, sendProgress);
};
```

Note: The exact API for sending notifications from a tool handler depends on the MCP SDK version. Check `@modelcontextprotocol/sdk` for the `server.notification()` method or the tool handler's `extra` parameter. The implementation may need adjustment based on what the SDK actually provides.

- [ ] **Step 7.4: Handle streaming in use-mcp-app.ts**

The MCP Apps SDK may forward `notifications/progress` as events. Listen for them and update the running cell's output incrementally:

```typescript
// In the useEffect that sets up event listeners:
app.addEventListener("notification", (event) => {
  if (event.method === "notifications/progress") {
    const progress = event.params?.progress as CellOutputProgress | undefined;
    if (!progress) return;

    // Append the new output to the running cell
    setCells((prev) =>
      prev.map((cell) => {
        if (cell.cellId !== progress.cellId) return cell;
        const outputs = cell.cellOutput?.outputs ?? [];
        return {
          ...cell,
          cellOutput: {
            ...cell.cellOutput!,
            outputs: [...outputs, progress.output],
          },
        };
      }),
    );
  }
});
```

Note: The exact event name and shape depends on how the MCP Apps SDK surfaces server notifications to the iframe. This may need adjustment based on SDK documentation.

- [ ] **Step 7.5: Update OutputArea for incremental rendering**

Currently `OutputArea` clears and re-renders all outputs on every update (`el.innerHTML = ""`). For streaming, this causes flicker as new outputs arrive.

Change to incremental: track the number of previously rendered outputs and only render new ones:

```typescript
const renderedCountRef = useRef(0);

useEffect(() => {
  const el = containerRef.current;
  if (!el) return;

  // Only render outputs we haven't rendered yet.
  const startIndex = renderedCountRef.current;
  for (let i = startIndex; i < outputs.length; i++) {
    const output = outputs[i];
    // ... existing dispatch logic ...
  }
  renderedCountRef.current = outputs.length;
}, [outputs]);

// Reset rendered count when the outputs array identity changes
// (new cell or re-run).
useEffect(
  () => {
    renderedCountRef.current = 0;
    if (containerRef.current) {
      containerRef.current.innerHTML = "";
    }
  },
  [
    /* key dependency that changes on new cell */
  ],
);
```

This is the trickiest part of streaming. The `outputs` array grows incrementally, but Preact's reference equality check on the array means we need a new array reference each time (which the `setCells` spread operator already provides). The `renderedCountRef` avoids re-rendering previously rendered outputs.

- [ ] **Step 7.6: Build and verify**

```bash
cd src/mcp-app && npm run build:ui
npm run test:unit
npm run lint
```

Note: Streaming is hard to unit test without a real kernel. Test what you can (progress type definitions, incremental rendering logic), and rely on E2E tests for the full flow.

- [ ] **Step 7.7: Commit**

```bash
git add src/mcp-app/ src/mcp/
git commit -m "feat(mcp-app): add streaming cell output via progress notifications"
```

---

## Task 8: Final Hygiene & E2E Verification

**Files:**

- Modify: `src/mcp/e2e/mcp-server.e2e.test.ts` (add tests for new MIME types)

- [ ] **Step 8.1: Add E2E tests for new renderers**

Add tests that verify `structuredContent` contains the expected MIME types:

```typescript
describe("rich MIME types", () => {
  it("captures Markdown output", async () => {
    // IPython.display.Markdown produces text/markdown
    const result = await client.callTool("colab_display_cell", {
      code: 'from IPython.display import Markdown\ndisplay(Markdown("# Hello\\n\\nWorld"))',
    });
    // Verify text/markdown is in the output data
  });

  it("captures LaTeX output", async () => {
    const result = await client.callTool("colab_display_cell", {
      code: 'from IPython.display import Latex\ndisplay(Latex("$E = mc^2$"))',
    });
    // Verify text/latex is in the output data
  });
});
```

- [ ] **Step 8.2: Full hygiene check**

```bash
npm run lint
npm run typecheck
npm run format
npm run test:unit
cd src/mcp-app && npm run build:ui
```

All must pass with 0 errors.

- [ ] **Step 8.3: Commit any fixes**

```bash
git add -u
git commit -m "test(mcp-app): add E2E tests for rich MIME types and final hygiene fixes"
```

---

## Summary

| Task | Description                 | New Files              | Dependencies Added      |
| ---- | --------------------------- | ---------------------- | ----------------------- |
| 1    | Pluggable renderer registry | — (rewrite)            | —                       |
| 2    | Markdown renderer           | `markdown-renderer.ts` | `marked` (12KB gz)      |
| 3    | KaTeX LaTeX renderer        | `latex-renderer.ts`    | `katex` (76KB gz)       |
| 4    | JSON renderer               | `json-renderer.ts`     | — (uses highlight.js)   |
| 5    | Plotly renderer             | `plotly-renderer.ts`   | CDN: plotly.js (353KB)  |
| 6    | Vega-Lite renderer          | `vega-renderer.ts`     | CDN: vega-embed (283KB) |
| 7    | Streaming cell output       | — (modifies existing)  | —                       |
| 8    | Hygiene & E2E               | — (test additions)     | —                       |

**Bundle size impact:** `marked` + `katex` add ~88KB gzipped to the single-file HTML. Plotly and Vega-Lite are loaded from CDN at runtime (not bundled). Total inline bundle increase is moderate.
