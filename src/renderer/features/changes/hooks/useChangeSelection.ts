import { useMemo, useRef, useState } from "react";
import type { ChangeSelectionMode } from "../change-list-model";

export function useChangeSelection(
  keys: string[],
  selected: string[],
  preview: string | undefined,
  onChange: (next: string[]) => void,
) {
  const anchor = useRef<string | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);

  const current = cursor && keys.includes(cursor) ? cursor : preview;

  const checked = useMemo(() => {
    const saved = new Set(selected);

    return new Set(keys.filter((key) => saved.has(key)));
  }, [keys, selected]);

  function clear() {
    anchor.current = null;
    setCursor(null);

    if (selected.length) onChange([]);
  }

  function choose(key: string, mode: ChangeSelectionMode) {
    setCursor(key);

    if (mode === "range" || mode === "addRange") {
      const start = keys.indexOf(anchor.current ?? current ?? key);
      const end = keys.indexOf(key);

      if (start >= 0 && end >= 0) {
        anchor.current = keys[start]!;
        const range = keys.slice(Math.min(start, end), Math.max(start, end) + 1);

        onChange(mode === "addRange" ? [...new Set([...checked, ...range])] : range);
        return;
      }
    }

    anchor.current = key;

    if (mode === "toggle") {
      const next = new Set(checked);

      if (!next.delete(key)) next.add(key);

      onChange([...next]);
    } else onChange([key]);
  }

  return { checked, current, choose, clear };
}
