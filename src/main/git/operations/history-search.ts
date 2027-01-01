import { t } from "@shared/i18n";
import type { GitService } from "../git-service";
import { assertFullObjectId } from "../validation";

const diffFlags = ["--no-ext-diff", "--no-textconv", "--diff-merges=first-parent"];
const batchSize = 1024;

function literal(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function historyPattern(text: string, wholeWords?: boolean) {
  const escaped = literal(text);
  return wholeWords ? `(^|[^[:alnum:]_])${escaped}([^[:alnum:]_]|$)` : escaped;
}

function metadataMatches(output: string, pattern: RegExp) {
  const fields = output.split("\0");
  const candidates = new Map<string, boolean>();
  // Each record starts with an empty field, then five fixed fields and nonempty paths.
  for (let i = 0; i < fields.length - 1;) {
    const oid = fields[i + 1]!;
    assertFullObjectId(oid, t("operations.readHistory"));
    let matches = fields.slice(i + 1, i + 6).some((value) => pattern.test(value));
    i += 6;
    while (fields[i]) {
      if (!matches) matches = pattern.test(fields[i]!);
      i++;
    }
    candidates.set(oid, matches);
  }
  return candidates;
}

interface ContentQuery {
  cwd: string;
  revisions: string[];
  paths: string[];
  text: string;
  everywhere: boolean;
  ignoreCase: boolean;
  wholeWords: boolean;
  offset: number;
  count: number;
}

export async function findHistoryMatches(git: GitService, query: ContentQuery) {
  const { cwd, revisions, paths, text, ignoreCase, wholeWords, offset, count } = query;
  const options = {
    cwd,
    operation: t("operations.readHistory"),
    maxStdoutBytes: 16 * 1024 * 1024,
    maxStderrBytes: 1024 * 1024,
  };

  const changes = async (args: string[], stdin?: string) => {
    const { stdout } = await git.exec(
      [
        "log",
        ...args,
        ...diffFlags,
        "--no-patch",
        "--format=%H",
        ...(!ignoreCase ? [] : ["--regexp-ignore-case"]),
        "-G" + historyPattern(text, wholeWords),
        "--",
        ...paths,
      ],
      { ...options, ...(stdin && { stdin }) },
    );
    const ids = stdout.trim().split("\n").filter(Boolean);
    for (const oid of ids) assertFullObjectId(oid, options.operation);
    return ids;
  };

  // Git applies --skip before -G, so skip matching IDs instead of unfiltered revisions.
  if (!query.everywhere) {
    const ids = await changes([...revisions, `--max-count=${offset + count}`]);
    return ids.slice(offset);
  }

  const escaped = literal(text);
  const pattern = new RegExp(
    wholeWords ? `(?:^|[^\\p{L}\\p{N}_])${escaped}(?:[^\\p{L}\\p{N}_]|$)` : escaped,
    !ignoreCase ? "u" : "iu",
  );
  const matches: string[] = [];
  let remaining = offset;

  for (let start = 0; ; start += batchSize) {
    const { stdout } = await git.exec(
      [
        "log",
        ...revisions,
        ...diffFlags,
        "--name-only",
        "--no-renames",
        "-z",
        "--format=%x00%H%x00%an%x00%ae%x00%B%x00%(decorate:prefix=,suffix=,separator=%x1f,tag=)",
        `--skip=${start}`,
        `--max-count=${batchSize}`,
        "--",
        ...paths,
      ],
      options,
    );

    const candidates = metadataMatches(stdout, pattern);
    const pending = [...candidates].filter(([, found]) => !found).map(([oid]) => oid);
    // Only inspect patches for commits that did not already match their metadata.
    if (pending.length) {
      const changed = await changes(["--no-walk=unsorted", "--stdin"], pending.join("\n") + "\n");
      for (const oid of changed) candidates.set(oid, true);
    }

    for (const [oid, found] of candidates) {
      if (!found) continue;
      if (remaining > 0) {
        remaining--;
        continue;
      }
      matches.push(oid);
      if (matches.length === count) return matches;
    }
    if (candidates.size < batchSize) return matches;
  }
}
