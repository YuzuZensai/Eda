export type ConflictSide = "current" | "incoming";
export type LineSelection = Record<ConflictSide, boolean[]>;

export interface ConflictBlock {
  original: string;
  base: string;
  labels: Record<ConflictSide, string>;
  current: string[];
  incoming: string[];
  selection: LineSelection | null;
}

export type ConflictText = (string | ConflictBlock)[];

// Textareas return LF for every line break. Keep the original bytes outside the edit.
export function applyConflictEdit(previous: string, value: string): string {
  if (!previous.includes("\r\n")) return value;

  let start = 0;
  let nextStart = 0;
  while (start < previous.length && nextStart < value.length) {
    if (previous.startsWith("\r\n", start) && value[nextStart] === "\n") start++;
    if (previous[start] !== value[nextStart]) break;
    start++;
    nextStart++;
  }

  let end = previous.length;
  let nextEnd = value.length;
  while (end > start && nextEnd > nextStart && previous[end - 1] === value[nextEnd - 1]) {
    end--;
    nextEnd--;
    if (previous[end] === "\n" && previous[end - 1] === "\r") end--;
  }

  return previous.slice(0, start) + value.slice(nextStart, nextEnd) + previous.slice(end);
}

export function readConflictText(text: string, markerSize: number): ConflictText {
  const parts: ConflictText = [];
  const markers = new RegExp(
    `^(<{${markerSize}}|\\|{${markerSize}}|={${markerSize}}|>{${markerSize}})(?: ([^\\r\\n]*))?\\r?(?:\\n|$)`,
    "gm",
  );
  let start: RegExpExecArray | null = null;
  let base: RegExpExecArray | null = null;
  let divider: RegExpExecArray | null = null;
  let cursor = 0;

  for (const marker of text.matchAll(markers)) {
    const kind = marker[0][0];
    if (kind === "<") {
      start = marker;
      base = null;
      divider = null;
    } else if (start && kind === "|" && !divider && !base) {
      base = marker;
    } else if (start && kind === "=" && !divider) {
      divider = marker;
    } else if (start && divider && kind === ">") {
      const end = marker.index + marker[0].length;
      if (cursor < start.index) parts.push(text.slice(cursor, start.index));
      parts.push({
        original: text.slice(start.index, end),
        base: base ? text.slice(base.index + base[0].length, divider.index) : "",
        labels: { current: start[2] ?? "", incoming: marker[2] ?? "" },
        current: lines(text.slice(start.index + start[0].length, base?.index ?? divider.index)),
        incoming: lines(text.slice(divider.index + divider[0].length, marker.index)),
        selection: null,
      });
      cursor = end;
      start = null;
    } else {
      start = null;
    }
  }
  if (cursor < text.length) parts.push(text.slice(cursor));
  return parts;
}

// Keep line terminators with their source so picking a line also preserves blank lines and CRLF.
function lines(text: string): string[] {
  return text.match(/[^\n]*\n|[^\n]+$/g) ?? [];
}

export function blockOutput(block: ConflictBlock, keepMarkers: boolean): string {
  const selection = block.selection;
  if (!selection) return keepMarkers ? block.original : block.base;
  return (
    block.current.filter((_, index) => selection.current[index]).join("") +
    block.incoming.filter((_, index) => selection.incoming[index]).join("")
  );
}

export function conflictOutput(parts: ConflictText, keepMarkers: boolean): string {
  return parts
    .map((part) => (typeof part === "string" ? part : blockOutput(part, keepMarkers)))
    .join("");
}

type ComparisonRow =
  | { kind: "header"; chunk: number }
  | { kind: "fold"; partIndex: number; count: number }
  | { kind: "context"; text: string; current: number; incoming: number }
  | { kind: "change"; chunk: number; offset: number; current: number; incoming: number };

export function conflictComparison(
  parts: ConflictText,
  expanded: ReadonlySet<number>,
  singleSide?: ConflictSide,
) {
  const rows: ComparisonRow[] = [];
  const headers: number[] = [];
  let current = 1;
  let incoming = 1;

  for (const [partIndex, part] of parts.entries()) {
    if (typeof part === "string") {
      const context = lines(part);
      const leading = partIndex === 0 ? 0 : 3;
      const trailing = partIndex === parts.length - 1 ? 0 : 3;
      const hidden = context.length - leading - trailing;
      for (let offset = 0; offset < context.length; offset++) {
        if (offset === leading && hidden > 3) {
          rows.push({ kind: "fold", partIndex, count: hidden });
          if (!expanded.has(partIndex)) {
            offset += hidden - 1;
            continue;
          }
        }
        rows.push({
          kind: "context",
          text: context[offset]!,
          current: current + offset,
          incoming: incoming + offset,
        });
      }
      current += context.length;
      incoming += context.length;
      continue;
    }

    const chunk = headers.length;
    headers.push(rows.length);
    rows.push({ kind: "header", chunk });
    const count = Math.max(
      1,
      singleSide ? part[singleSide].length : Math.max(part.current.length, part.incoming.length),
    );
    for (let offset = 0; offset < count; offset++) {
      rows.push({
        kind: "change",
        chunk,
        offset,
        current: current + offset,
        incoming: incoming + offset,
      });
    }
    current += part.current.length;
    incoming += part.incoming.length;
  }

  return { rows, headers };
}
