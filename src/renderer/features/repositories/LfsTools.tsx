import { errorMessage } from "@shared/errors";
import { t } from "@shared/i18n";
import type { LfsAction, LfsResult } from "@shared/integrations/remotes";
import { useState } from "react";
import { Button, Disclosure, Field, Input, TextButton } from "../../components/ui/index";

import { GitOutput } from "../sync/GitOutput";
import { TransferProgress } from "../sync/TransportFields";

function lockRows(output: string) {
  try {
    const locks: unknown = JSON.parse(output);

    if (!Array.isArray(locks)) return null;

    const rows: string[] = [];
    const entries: unknown[] = locks;

    for (const lock of entries) {
      if (typeof lock !== "object" || !lock || !("path" in lock) || typeof lock.path !== "string")
        return null;

      const owner = "owner" in lock ? lock.owner : null;
      const name =
        owner && typeof owner === "object" && "name" in owner && typeof owner.name === "string"
          ? owner.name
          : null;

      rows.push(name ? lock.path + " · " + name : lock.path);
    }

    return rows;
  } catch {
    return null;
  }
}

export function LfsTools({ id }: { id: string }) {
  const [pattern, setPattern] = useState("");
  const [remote, setRemote] = useState("origin");
  const [path, setPath] = useState("");

  const [running, setRunning] = useState<LfsAction["kind"] | null>(null);
  const [result, setResult] = useState<{
    kind: LfsAction["kind"];
    value?: LfsResult;
    error?: string;
  } | null>(null);

  const busy = running !== null;

  const run = async (action: LfsAction) => {
    if (busy) return;

    setRunning(action.kind);
    setResult(null);

    try {
      const response = await window.eda.repository.lfs(id, action);

      setResult(
        response.ok
          ? { kind: action.kind, value: response.value }
          : { kind: action.kind, error: errorMessage(response.error) },
      );
    } catch (error) {
      setResult({ kind: action.kind, error: errorMessage(error) });
    } finally {
      setRunning(null);
    }
  };

  const preview = result?.value?.preview;

  const feedback = (...kinds: LfsAction["kind"][]) => {
    if (running && kinds.includes(running))
      return <TransferProgress repositoryId={id} kindKey="lfs.title" />;
    if (!result || !kinds.includes(result.kind)) return null;
    if (result.error) return <p role="alert">{result.error}</p>;

    const output = result.value?.output ?? "";
    const locks = result.kind === "locks" ? lockRows(output) : null;
    let message = t("lfs.success", { action: t(`lfs.${result.kind}`) });

    if (result.kind === "install") message = t("lfs.ready");
    if (result.kind === "locks")
      message = locks ? t("lfs.lockCount", { count: locks.length }) : t("lfs.invalidLocks");

    if (result.kind === "previewPrune") {
      message = t("lfs.noPreview");

      if (preview)
        message =
          "token" in preview
            ? t("lfs.candidates", { count: preview.count, size: preview.size })
            : t("lfs.none");
    }

    return (
      <div className="space-y-1 text-sm">
        <p role="status">{message}</p>

        {locks && (
          <ul className="max-h-40 overflow-auto">
            {locks.map((row) => (
              <li key={row} className="mono selectable break-all">
                {row}
              </li>
            ))}
          </ul>
        )}

        <GitOutput output={output} />
      </div>
    );
  };

  const button = (action: LfsAction, disabled = false) => (
    <TextButton key={action.kind} disabled={busy || disabled} onClick={() => void run(action)}>
      {action.kind === "previewPrune" && result?.kind === "previewPrune" && !preview
        ? t("lfs.retry")
        : t(`lfs.${action.kind}`)}
    </TextButton>
  );
  return (
    <div className="space-y-4 text-sm">
      <div className="space-y-2">
        {button({ kind: "install" })}
        {feedback("install")}

        <Field label={t("lfs.pattern")}>
          {(field) => (
            <Input {...field} value={pattern} onChange={(e) => setPattern(e.target.value)} />
          )}
        </Field>
        <div className="flex flex-wrap gap-2">
          {button({ kind: "track", pattern }, !pattern)}
          {button({ kind: "untrack", pattern }, !pattern)}
        </div>

        {feedback("track", "untrack")}
      </div>

      <div className="space-y-2 border-t border-border-subtle pt-3">
        <Field label={t("lfs.remote")}>
          {(field) => (
            <Input {...field} value={remote} onChange={(e) => setRemote(e.target.value)} />
          )}
        </Field>
        <div className="flex flex-wrap gap-2">
          {(["fetch", "pull", "push"] as const).map((kind) => button({ kind, remote }, !remote))}
        </div>

        {feedback("fetch", "pull", "push")}
      </div>

      <Disclosure title={t("lfs.lockTitle")}>
        {button({ kind: "locks", remote }, !remote)}
        {feedback("locks")}

        <Field label={t("lfs.path")}>
          {(field) => <Input {...field} value={path} onChange={(e) => setPath(e.target.value)} />}
        </Field>
        <div className="flex flex-wrap gap-2">
          {button({ kind: "lock", remote, path }, !remote || !path)}
          {button({ kind: "unlock", remote, path }, !remote || !path)}
        </div>

        {feedback("lock", "unlock")}
      </Disclosure>

      <Disclosure title={t("lfs.cleanup")}>
        {button({ kind: "previewPrune" })}
        {feedback("previewPrune", "prune")}

        {preview && "token" in preview && (
          <Button
            variant="danger"
            onClick={() => void run({ kind: "prune", token: preview.token })}
          >
            {t("lfs.prune")}
          </Button>
        )}
      </Disclosure>
    </div>
  );
}
