/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import hljs from "highlight.js/lib/core";
import python from "highlight.js/lib/languages/python";
import { useRef, useEffect, useCallback } from "preact/hooks";

hljs.registerLanguage("python", python);

interface CodeBlockProps {
  /** The initial Python source code. */
  code: string;
  /** Whether the code block is currently visible (not collapsed). */
  visible?: boolean;
  /** Called whenever the user edits the code in the textarea. */
  onCodeChange?: (code: string) => void;
  /** Called when the user presses Shift+Enter in the textarea. */
  onShiftEnter?: () => void;
}

/**
 * Renders an editable Python code block with syntax highlighting.
 *
 * Uses a transparent textarea layered over a highlighted `<pre><code>`
 * overlay. The user types in the textarea (visible caret, invisible
 * text); the `<pre>` overlay shows the syntax-highlighted result.
 *
 * @param root0 - The component props containing the Python
 * source code and optional callbacks.
 * @returns The rendered code block component.
 */
export function CodeBlock({
  code,
  visible = true,
  onCodeChange,
  onShiftEnter,
}: CodeBlockProps) {
  const codeRef = useRef<HTMLElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  /**
   * Re-highlights the `<pre><code>` overlay to match the given source.
   *
   * @param source - The Python source code to highlight.
   */
  const highlightCode = useCallback((source: string) => {
    if (codeRef.current) {
      // Use hljs.highlight directly rather than highlightElement to
      // avoid the DOM-read → DOM-write cycle. Append a newline so the
      // last line's height is accounted for.
      const result = hljs.highlight(source, { language: "python" });
      codeRef.current.innerHTML = result.value + "\n";
    }
  }, []);

  /**
   * Syncs textarea and wrap heights so the absolute-positioned
   * textarea fills the same space as the pre overlay.
   */
  const syncHeights = useCallback(() => {
    const textarea = textareaRef.current;
    const wrap = wrapRef.current;
    if (!textarea || !wrap) return;

    textarea.style.height = "auto";
    const height = `${String(textarea.scrollHeight)}px`;
    textarea.style.height = height;
    wrap.style.height = height;
  }, []);

  // Initialize on first render and when the code prop changes.
  useEffect(() => {
    const textarea = textareaRef.current;
    if (textarea) {
      textarea.value = code;
    }
    highlightCode(code);
    // Defer syncHeights to next frame so the pre has laid out.
    requestAnimationFrame(syncHeights);
  }, [code, highlightCode, syncHeights]);

  // Re-sync heights when the block becomes visible (un-collapsed).
  // When collapsed (display:none), scrollHeight is 0; we need to
  // recalculate once the element is visible again.
  useEffect(() => {
    if (visible) {
      requestAnimationFrame(syncHeights);
    }
  }, [visible, syncHeights]);

  const handleInput = useCallback(
    (e: Event) => {
      const textarea = e.target as HTMLTextAreaElement;
      const value = textarea.value;

      highlightCode(value);
      syncHeights();
      onCodeChange?.(value);
    },
    [highlightCode, syncHeights, onCodeChange],
  );

  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (e.shiftKey && e.key === "Enter") {
        e.preventDefault();
        onShiftEnter?.();
      }
    },
    [onShiftEnter],
  );

  return (
    <div ref={wrapRef} className="code-editor-wrap">
      <textarea
        ref={textareaRef}
        className="code-editor-textarea"
        onInput={handleInput}
        onKeyDown={handleKeyDown}
        spellcheck={false}
        autocomplete="off"
        autocorrect="off"
        autocapitalize="off"
      />
      <pre className="code-block">
        <code ref={codeRef} className="language-python" />
      </pre>
    </div>
  );
}
