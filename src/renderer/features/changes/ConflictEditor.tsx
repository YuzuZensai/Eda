import { errorAction, errorMessage } from "@shared/errors";
import { t } from "@shared/i18n";
import { GIT_FILE_MODE } from "@shared/repository/git-file-mode";
import { conflictSides } from "@shared/workflows/conflict-sides";
import { scanConflictMarkers } from "@shared/workflows/conflict-markers";
import type { ConflictPreview, ResolveConflictRequest } from "@shared/workflows/workflow";
import { useEffect, useRef, useState } from "react";
import { Button, Dialog, IconButton, StateMessage, StatusBanner } from "../../components/ui/index";
import { PanelHeader } from "../../components/layout/PanelHeader";
import { ArrowLeftIcon, RefreshIcon } from "../../components/ui/icons";
import { canEditConflict, ConflictResultView, hasSubmoduleConflict } from "./ConflictResultView";
import { ConflictBlockEditor } from "./ConflictBlockEditor";
import { conflictOutput, readConflictText, type ConflictText } from "./conflict-text";
import { useRepositoryStore } from "../../stores/repository-store";

const conflictTypes: Record<string, string> = {
  DD: t("conflicts.deletedOnBothSides"),
  AU: t("conflicts.addedOnCurrentSide"),
  UD: t("conflicts.deletedOnIncomingSide"),
  UA: t("conflicts.addedOnIncomingSide"),
  DU: t("conflicts.deletedOnCurrentSide"),
  AA: t("conflicts.addedOnBothSides"),
  UU: t("conflicts.modifiedOnBothSides"),
};

function initialChoice(preview: ConflictPreview): ResolveConflictRequest["choice"] {
  if (canEditConflict(preview)) return "text";
  return hasSubmoduleConflict(preview) ? "current" : "worktree";
}

interface ConflictDraft {
  preview: ConflictPreview;
  parts: ConflictText;
  choice: ResolveConflictRequest["choice"];
}

function initialDraft(preview: ConflictPreview): ConflictDraft {
  return {
    preview,
    parts: readConflictText(preview.output ?? "", preview.markerSize),
    choice: initialChoice(preview),
  };
}

// Retain only unsaved edits when the user switches tabs. Keeping the original preview
// token lets Git reject a draft if its file or operation changed in the meantime.
const drafts = new Map<string, ConflictDraft>();

export function ConflictEditor({
  repositoryId,
  path,
  onBack,
}: {
  repositoryId: string;
  path: string;
  onBack: () => void;
}) {
  const status = useRepositoryStore((state) => state.status);
  const identityId = useRepositoryStore((state) => state.identityId);
  const owner = JSON.stringify([identityId, repositoryId, path]);
  const [file, setFile] = useState<ConflictDraft | null>(() => drafts.get(owner) ?? null);
  const [manualToken, setManualToken] = useState<string | null>(null);
  const preview = file?.preview;
  const parts = file?.parts ?? [];
  const output = conflictOutput(parts, true);
  const choice = file?.choice ?? "text";
  const [busy, setBusy] = useState(!file);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [leave, setLeave] = useState<(() => void) | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const request = useRef(0);
  const change = status?.changes.find((entry) => entry.path === path && entry.kind === "unmerged");
  const writable = !!change && status?.capabilities?.write !== false;

  const update = (next: ConflictDraft) => {
    if (
      conflictOutput(next.parts, true) === (next.preview.output ?? "") &&
      next.choice === initialChoice(next.preview)
    )
      drafts.delete(owner);
    else drafts.set(owner, next);
    setFile(next);
  };
  const guard = (next: () => void) => {
    if (busy) return;
    if (drafts.has(owner)) setLeave(() => next);
    else next();
  };

  const inspect = async (keepEdits = false) => {
    const revision = ++request.current;
    setBusy(true);
    setError(null);
    try {
      const result = await window.eda.conflicts.inspect(repositoryId, path);
      if (request.current !== revision) return;
      if (!result.ok) {
        setError(errorMessage(result.error));
        return;
      }
      const preview = result.value;
      if (keepEdits && file?.choice === "text" && !canEditConflict(preview)) {
        setError(t("conflicts.fileTypeChanged"));
        return;
      }
      update(keepEdits && file ? { ...file, preview } : initialDraft(preview));
    } catch (failure) {
      if (request.current === revision) setError(errorMessage(failure));
    } finally {
      if (request.current === revision) setBusy(false);
    }
  };

  useEffect(() => {
    heading.current?.focus();
    if (!drafts.has(owner)) void inspect();
    return () => {
      request.current++;
    };
  }, [owner]);

  const save = async (stage: boolean) => {
    if (!preview) return;

    setBusy(true);
    setError(null);
    setMessage(null);

    const revision = request.current;
    const submitted = drafts.get(owner);
    try {
      const result = await window.eda.conflicts.resolve({
        repositoryId,
        token: preview.token,
        choice,
        ...(choice === "text" ? { text: output } : {}),
        stage,
      });

      if (result.ok && drafts.get(owner) === submitted) drafts.delete(owner);
      if (request.current !== revision) return;
      if (!result.ok) {
        setError([errorMessage(result.error), errorAction(result.error)].filter(Boolean).join(" "));
        return;
      }

      await useRepositoryStore.getState().syncFromDisk();
      if (request.current !== revision) return;
      if (!stage) {
        setMessage(t("conflicts.savedOutput", { path }));
        await inspect();
        return;
      }

      const store = useRepositoryStore.getState();
      const next = store.status?.changes.find(
        (entry) => entry.kind === "unmerged" && entry.path !== path,
      );
      if (next) await store.selectChange(next, "conflicted");
      else onBack();
    } catch (failure) {
      if (request.current === revision) setError(errorMessage(failure));
    } finally {
      if (request.current === revision) setBusy(false);
    }
  };

  const external = async () => {
    if (!preview) return;

    setBusy(true);
    setError(null);
    setMessage(null);

    const revision = request.current;
    try {
      const result = await window.eda.conflicts.external(repositoryId, preview.token);

      if (request.current !== revision) return;
      await useRepositoryStore.getState().syncFromDisk();
      if (request.current !== revision) return;

      if (!result.ok) {
        setError(errorMessage(result.error));
        return;
      }

      update({
        preview,
        parts: readConflictText(result.value.text, preview.markerSize),
        choice: "text",
      });
      setMessage(result.value.stale ? t("conflicts.toolResultStale") : t("conflicts.toolFinished"));
    } catch (failure) {
      if (request.current === revision) setError(errorMessage(failure));
    } finally {
      if (request.current === revision) setBusy(false);
    }
  };

  const submodule = preview && hasSubmoduleConflict(preview);
  const selectedSide = choice === "current" || choice === "incoming" ? preview?.[choice] : null;
  const indexOnly = submodule && (!selectedSide || selectedSide.mode === GIT_FILE_MODE.submodule);
  const manual = manualToken === preview?.token;
  const undecided = parts.some((part) => typeof part !== "string" && !part.selection);
  const previewOnly = choice === "text" && undecided && !manual;
  const markers =
    choice === "text" &&
    !!preview &&
    (undecided || scanConflictMarkers(preview.markerSize)(output, true));
  const sides = conflictSides(preview?.workflow?.kind);

  return (
    <section
      aria-label={t("conflicts.title")}
      className="merge-editor app-canvas flex min-h-0 flex-1 flex-col bg-bg-base"
    >
      <PanelHeader
        headingAs="h2"
        headingRef={heading}
        label={path}
        title={<span title={path}>{path.split("/").at(-1)}</span>}
        leading={
          <IconButton
            size="xs"
            aria-label={t("conflicts.backToWorkingTree")}
            title={t("conflicts.backToWorkingTree")}
            onClick={() =>
              guard(() => {
                drafts.delete(owner);
                onBack();
              })
            }
            disabled={busy}
            icon={<ArrowLeftIcon size={14} aria-hidden="true" />}
          />
        }
      >
        {change && (
          <span className="min-w-0 truncate text-xs text-git-conflict">
            {conflictTypes[change.index + change.worktree] ?? t("conflicts.unresolved")}
          </span>
        )}
        <Button
          size="sm"
          className="ml-auto"
          disabled={
            busy || !preview || !writable || indexOnly || choice === "worktree" || previewOnly
          }
          onClick={() => void save(false)}
        >
          {t("conflicts.saveOutput")}
        </Button>
        <Button
          size="sm"
          variant="primary"
          disabled={
            busy ||
            !preview ||
            !writable ||
            markers ||
            (choice === "worktree" && preview.hasMarkers)
          }
          onClick={() => void save(true)}
        >
          {t("conflicts.saveAndMarkResolved")}
        </Button>
      </PanelHeader>
      {message && (
        <p role="status" className="px-4 pt-2 text-xs text-git-added">
          {message}
        </p>
      )}
      {error && (
        <StateMessage
          tone="error"
          title={error}
          action={
            <Button disabled={busy} onClick={() => void inspect(!!file)}>
              {t("workspace.tryAgain")}
            </Button>
          }
        />
      )}
      {!preview && busy && (
        <StateMessage className="flex-1" tone="loading" title={t("conflicts.openingFile")} />
      )}
      <div className="flex min-h-0 flex-1 flex-col overflow-auto">
        {preview && (
          <ConflictResultView
            preview={preview}
            sides={sides}
            choice={choice}
            onChoose={(choice) => update({ preview, parts, choice })}
            busy={busy}
            tools={
              <>
                <Button
                  size="sm"
                  variant="quiet"
                  disabled={busy || !canEditConflict(preview)}
                  onClick={() => guard(() => void external())}
                >
                  {t("conflicts.externalTool")}
                </Button>
                <IconButton
                  size="xs"
                  disabled={busy}
                  onClick={() => void inspect(drafts.has(owner))}
                  aria-label={t("common.refresh")}
                  title={drafts.has(owner) ? t("conflicts.recheckDisk") : t("common.refresh")}
                  icon={<RefreshIcon size={14} aria-hidden="true" />}
                />
              </>
            }
            notices={
              <>
                {preview.workflow?.kind === "rebase" && (
                  <p className="px-3 py-1.5 text-xs text-text-secondary">
                    {t("conflicts.rebaseSides")}
                  </p>
                )}

                {!canEditConflict(preview) && !submodule && (
                  <p className="px-3 py-1.5 text-xs text-text-secondary">
                    {t("conflicts.wholeFileOnly")}
                  </p>
                )}

                {indexOnly && (
                  <p className="px-3 py-1.5 text-xs text-text-secondary">
                    {t("conflicts.submoduleIndex")}
                  </p>
                )}

                {submodule && !indexOnly && preview.outputKind === "directory" && (
                  <p className="px-3 py-1.5 text-xs text-text-secondary">
                    {t("conflicts.directoryObstruction")}
                  </p>
                )}

                {[preview.current, preview.incoming].some(
                  (value) => value?.mode === GIT_FILE_MODE.symlink,
                ) && (
                  <p className="px-3 py-1.5 text-xs text-text-secondary">
                    {t("conflicts.symlinkChoice")}
                  </p>
                )}

                {choice === "worktree" && preview.hasMarkers && (
                  <StatusBanner
                    tone="warning"
                    label={t("conflicts.workingFile")}
                    title={t("conflicts.markersOnDisk")}
                  >
                    {t("conflicts.markersOnDisk")}
                  </StatusBanner>
                )}
              </>
            }
          >
            <ConflictBlockEditor
              key={preview.token}
              parts={parts}
              onChange={(parts) => update({ preview, parts, choice })}
              markerSize={preview.markerSize}
              manual={manual}
              onManualChange={(enabled) => setManualToken(enabled ? preview.token : null)}
              busy={busy}
              markers={markers}
              sides={sides}
              branch={status?.branch.head}
            />
          </ConflictResultView>
        )}
      </div>

      {leave && (
        <Dialog
          title={t("conflicts.discardTitle")}
          onClose={() => setLeave(null)}
          footer={
            <>
              <Button variant="quiet" onClick={() => setLeave(null)}>
                {t("conflicts.keepEditing")}
              </Button>

              <Button
                onClick={() => {
                  const next = leave;
                  setLeave(null);
                  next();
                }}
              >
                {t("conflicts.discardEditorEdits")}
              </Button>
            </>
          }
        >
          <p className="text-sm">{t("conflicts.saveBeforeLeaving")}</p>
        </Dialog>
      )}
    </section>
  );
}
