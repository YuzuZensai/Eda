// Forced progress prints intermediate totals and repeats the final object with ", done.".
export function parsePrunePreview(output: string) {
  const lines = output
    .split(/[\r\n]+/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (!lines.at(-1)?.endsWith(", done.")) return null;

  const summary = lines.findLast((line) => line.includes("would be pruned"));
  if (!summary) {
    const totals = lines.at(-1)?.match(/^(\d+) local objects?, (\d+) retained, done\.$/);

    return totals && totals[1] === totals[2] ? { objects: [], size: "" } : null;
  }

  const match = /^(\d+) files? would be pruned \(([\d.]+ [A-Za-z]+)\)(?:, done\.)?$/.exec(summary);
  if (!match) return null;

  const objects = new Set<string>();

  for (const line of lines.slice(lines.lastIndexOf(summary) + 1)) {
    const oid = /^\* ([a-f0-9]{64}) \([\d.]+ [A-Za-z]+\)(?:, done\.)?$/.exec(line)?.[1];
    if (!oid) return null;

    objects.add(oid);
  }

  if (objects.size !== Number(match[1])) return null;

  return { objects: [...objects].sort(), size: match[2]! };
}
