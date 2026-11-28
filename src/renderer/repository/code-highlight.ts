export const MAX_HIGHLIGHT_LINE_CHARS = 2_000;

export interface TextToken {
  kind: "plain" | "keyword" | "string" | "number" | "comment";
  text: string;
  emphasized?: boolean;
}

const KEYWORDS = new Set([
  "async",
  "await",
  "break",
  "case",
  "class",
  "const",
  "continue",
  "default",
  "else",
  "export",
  "extends",
  "false",
  "for",
  "function",
  "if",
  "import",
  "interface",
  "let",
  "new",
  "null",
  "return",
  "static",
  "switch",
  "throw",
  "true",
  "type",
  "undefined",
  "while",
  "yield",
]);

export function highlightLine(text: string): TextToken[] {
  if (text.length > MAX_HIGHLIGHT_LINE_CHARS) return [{ kind: "plain", text }];

  const parts =
    text.match(
      /\/\/.*|#.*|`[^`]*`|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\b\d+(?:\.\d+)?\b|\b[A-Za-z_$][\w$]*\b|\s+|./g,
    ) ?? [];

  return parts.map((part) => ({
    text: part,
    kind:
      part.startsWith("//") || part.startsWith("#")
        ? "comment"
        : /^['"`]/.test(part)
          ? "string"
          : /^\d/.test(part)
            ? "number"
            : KEYWORDS.has(part)
              ? "keyword"
              : "plain",
  }));
}
