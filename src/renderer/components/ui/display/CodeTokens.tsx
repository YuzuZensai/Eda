import type { TextToken } from "../../../repository/code-highlight";
import { diffSearchMatches } from "../../../repository/diff-search";
import { cx } from "../cx";

export function CodeTokens({
  tokens,
  query = "",
  active = false,
}: {
  tokens: TextToken[];
  query?: string;
  active?: boolean;
}) {
  const matches = query ? diffSearchMatches(tokens.map((token) => token.text).join(""), query) : [];
  let offset = 0;
  let matchIndex = 0;

  return tokens.map((token, index) => {
    const start = offset;

    offset += token.text.length;

    const parts = [];
    let cursor = start;

    while (matchIndex < matches.length) {
      const match = matches[matchIndex]!;

      if (match.start >= offset) break;

      const from = Math.max(cursor, match.start);
      const to = Math.min(offset, match.end);

      if (from > cursor) parts.push(token.text.slice(cursor - start, from - start));

      parts.push(
        <mark
          key={from}
          data-active-search-match={active || undefined}
          className={
            active
              ? "bg-accent text-text-inverse rounded-xs outline outline-1 outline-text-primary underline decoration-2"
              : "bg-git-modified text-text-inverse rounded-xs"
          }
        >
          {token.text.slice(from - start, to - start)}
        </mark>,
      );
      cursor = to;

      if (match.end > offset) break;

      matchIndex++;
    }

    if (cursor < offset) parts.push(token.text.slice(cursor - start));

    return (
      <span
        key={index}
        className={cx(
          token.kind !== "plain" && `code-${token.kind}`,
          token.emphasized && "bg-accent-muted",
        )}
      >
        {parts}
      </span>
    );
  });
}
