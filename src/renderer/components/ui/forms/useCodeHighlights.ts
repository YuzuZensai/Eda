import { useLayoutEffect, type RefObject } from "react";
import { highlightLine } from "../../../repository/code-highlight";

// Electron exposes textarea value ranges ahead of TypeScript's DOM declarations.
interface ValueRange extends AbstractRange {
  disconnect(): void;
}

function supportsValueRanges(
  field: HTMLTextAreaElement,
): field is HTMLTextAreaElement & { createValueRange(start: number, end: number): ValueRange } {
  return "createValueRange" in field && typeof field.createValueRange === "function";
}

function registerRange(name: string, range: ValueRange) {
  let highlight = CSS.highlights.get(name);
  if (!highlight) {
    highlight = new Highlight();
    CSS.highlights.set(name, highlight);
  }
  highlight.add(range);
  return () => {
    highlight.delete(range);
    range.disconnect();
    if (!highlight.size) CSS.highlights.delete(name);
  };
}

/** Color the visible lines of an unwrapped native textarea. */
export function useCodeHighlights(
  ref: RefObject<HTMLTextAreaElement | null>,
  value: string,
  emphasis?: { start: number; end: number },
) {
  useLayoutEffect(() => {
    const field = ref.current;
    if (!field || !supportsValueRanges(field)) return;

    // Textarea offsets use LF even when the conflict draft retains CRLF.
    const text = field.value;
    const starts = [0];
    for (let i = text.indexOf("\n"); i !== -1; i = text.indexOf("\n", i + 1)) starts.push(i + 1);

    const cleanups: (() => void)[] = [];
    let start = 0;
    let end = 0;

    function clear() {
      for (const remove of cleanups) remove();
      cleanups.length = 0;
    }

    const paint = () => {
      const style = getComputedStyle(field);
      const padding = parseFloat(style.paddingTop);
      // Use the laid-out height so fractional line heights stay aligned deep in large files.
      const lineHeight =
        (field.scrollHeight - padding - parseFloat(style.paddingBottom)) / starts.length;
      if (lineHeight <= 0) return;
      const top = field.scrollTop - padding;
      const first = Math.max(0, Math.floor(top / lineHeight));
      const last = Math.min(starts.length, Math.ceil((top + field.clientHeight) / lineHeight));
      if (first >= start && last <= end) return;

      clear();
      start = Math.max(0, first - 8);
      end = Math.min(starts.length, last + 8);
      for (let line = start; line < end; line++) {
        let offset = starts[line]!;
        const next = starts[line + 1];
        const content = text.slice(offset, next === undefined ? text.length : next - 1);
        for (const token of highlightLine(content)) {
          if (token.kind !== "plain") {
            const name = `eda-code-${token.kind}`;
            const range = field.createValueRange(offset, offset + token.text.length);
            cleanups.push(registerRange(name, range));
          }
          offset += token.text.length;
        }
      }
    };

    paint();
    const observer = new ResizeObserver(paint);
    observer.observe(field);
    field.addEventListener("scroll", paint);
    return () => {
      observer.disconnect();
      field.removeEventListener("scroll", paint);
      clear();
    };
  }, [ref, value]);

  const start = emphasis?.start;
  const end = emphasis?.end;
  useLayoutEffect(() => {
    const field = ref.current;
    if (
      !field ||
      !supportsValueRanges(field) ||
      start === undefined ||
      end === undefined ||
      start >= end
    )
      return;
    return registerRange("eda-code-emphasis", field.createValueRange(start, end));
  }, [ref, value, start, end]);
}
