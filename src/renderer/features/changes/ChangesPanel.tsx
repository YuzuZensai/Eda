import { errorMessage } from "@shared/errors";
import { categorizeChanges } from "../../repository/working-changes";
import { t } from "@shared/i18n";
import { MAX_FILE_VIEW_PATHS, defaultFileView, type FileView } from "@shared/preferences/file-view";
import type { RepositoryChange } from "@shared/repository/repository-read";
import {
  ArchiveIcon as Archive,
  CopyIcon as Copy,
  DiffIcon as FileDiff,
  EyeOffIcon as EyeOff,
  FileIcon,
  HistoryIcon as History,
  MinusIcon as Minus,
  PackageCheckIcon as PackageCheck,
  PencilIcon as Pencil,
  PlusIcon as Plus,
  Trash2Icon as Trash2,
  CloseIcon as X,
} from "../../components/ui/icons";
import { type Ref, useCallback, useEffect, useMemo, useState } from "react";
import { PanelHeader } from "../../components/layout/PanelHeader";
import { usePanel } from "../../components/layout/hooks/usePanel";
import { LoadingContent, Skeleton } from "../../components/ui/feedback/Skeleton";
import {
  Button,
  ContextPopover,
  ErrorDialog,
  IconButton,
  MenuItem,
  MenuSubmenu,
  TreeIcon,
} from "../../components/ui/index";
import { WorkingFileDialog } from "./WorkingFileDialog";
import { MailboxDialog } from "./MailboxDialog";
import { usePreferencesStore } from "../../stores/preferences-store";
import { useRepositoryStore, type ChangeArea } from "../../stores/repository-store";
import { useSessionStore } from "../../stores/session-store";
import { copyText } from "../../utils/clipboard";
import { ChangeFilters } from "./ChangeFilters";
import { ChangeList } from "./ChangeList";
import { DiscardDialog } from "./DiscardDialog";
import {
  buildChangeRows,
  changeKey,
  type ChangeFileRow,
  type ChangeSelectionMode,
} from "./change-list-model";
import { useChangeSelection } from "./hooks/useChangeSelection";

import { IgnoredFilesDialog } from "./IgnoredFilesDialog";

const MAX_BATCH_PATHS = 256;

export function ChangesPanel({
  pending = false,
  ref,
}: {
  pending?: boolean;
  ref?: Ref<HTMLElement>;
}) {
  const mailbox = usePreferencesStore((state) => state.values.mailboxPreview.value);
  const [workingFile, setWorkingFile] = useState<{ id: string; path: string } | null>(null);
  const [mailboxId, setMailboxId] = useState<string | null>(null);
  const [applyingPatch, setApplyingPatch] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [ignoredRepository, setIgnoredRepository] = useState<string | null>(null);

  const [discard, setDiscard] = useState<{ repositoryId: string; paths: string[] | null } | null>(
    null,
  );

  const [menu, setMenu] = useState<{
    repositoryId: string;
    identityId: string | null;
    change: RepositoryChange;
    area: ChangeArea;
    stagePaths: string[];
    unstagePaths: string[];
    stashPaths: string[];
    x: number;
    y: number;
  } | null>(null);

  const identityId = useRepositoryStore((state) => state.identityId);
  const status = useRepositoryStore((state) => state.status);
  const selection = useRepositoryStore((state) => state.selection);
  const selectChange = useRepositoryStore((state) => state.selectChange);
  const truncated = useRepositoryStore((state) => state.truncatedChanges);
  const panel = usePanel("rail");
  const stage = useRepositoryStore((state) => state.stage);
  const unstage = useRepositoryStore((state) => state.unstage);
  const stash = useRepositoryStore((state) => state.stash);

  const writing = useRepositoryStore(
    (state) => pending || state.writing || state.status?.capabilities?.write === false,
  );

  const repositoryId = useRepositoryStore((state) => state.repositoryId);

  useEffect(() => setMenu(null), [repositoryId, identityId, pending]);

  const grouped = useSessionStore((state) =>
    repositoryId ? (state.snapshot?.session.views[repositoryId]?.grouped ?? false) : false,
  );

  const savedFiles = useSessionStore((state) =>
    repositoryId ? state.snapshot?.session.views[repositoryId]?.files : undefined,
  );

  const files = useMemo(() => savedFiles ?? defaultFileView(grouped), [savedFiles, grouped]);

  const updateFiles = useCallback(
    (change: Partial<FileView>) => {
      if (repositoryId)
        useSessionStore.getState().setView(repositoryId, {
          files: { ...files, ...change },
          grouped: (change.mode ?? files.mode) === "tree",
        });
    },
    [repositoryId, files],
  );

  const allCategories = useMemo(() => categorizeChanges(status?.changes ?? []), [status?.changes]);

  const categories = useMemo(() => {
    const query = files.query.toLocaleLowerCase();

    const filter = (changes: RepositoryChange[]) =>
      changes.filter(
        (change) =>
          change.path.toLocaleLowerCase().includes(query) &&
          (!files.status || change.index === files.status || change.worktree === files.status),
      );

    return {
      conflicted: filter(allCategories.conflicted),
      staged: filter(allCategories.staged),
      unstaged: filter(allCategories.unstaged),
      untracked: filter(allCategories.untracked),
    };
  }, [allCategories, files.query, files.status]);

  const { mode, collapsed } = files;
  const rows = useMemo(
    () => buildChangeRows(categories, { mode, collapsed }),
    [categories, mode, collapsed],
  );

  const choices = useMemo(() => rows.filter((row) => row.kind === "change"), [rows]);
  const keys = useMemo(
    () => choices.filter((row) => row.area !== "conflicted").map(changeKey),
    [choices],
  );

  const updateSelection = (selected: string[]) => {
    if (selected.length > MAX_FILE_VIEW_PATHS) {
      setActionError(t("changesPanel.selectionLimit", { limit: MAX_FILE_VIEW_PATHS }));
      return;
    }

    updateFiles({ selected });
  };

  const { checked, current, choose, clear } = useChangeSelection(
    keys,
    files.selected,
    selection?.kind === "change" ? `${selection.area}:${selection.path}` : undefined,
    updateSelection,
  );

  const currentIndex = choices.findIndex((row) => changeKey(row) === current);

  useEffect(() => {
    if (!pending && status && checked.size !== files.selected.length)
      updateFiles({ selected: [...checked] });
  }, [pending, status, checked, files.selected, updateFiles]);

  const { checkedStage, checkedUnstage } = useMemo(() => {
    const checkedStage: string[] = [];
    const checkedUnstage: string[] = [];

    for (const row of choices) {
      if (!checked.has(changeKey(row))) continue;

      if (row.area === "staged") checkedUnstage.push(row.change.path);
      else checkedStage.push(row.change.path);
    }

    return { checkedStage, checkedUnstage };
  }, [choices, checked]);

  const selectFile = (row: ChangeFileRow, mode: ChangeSelectionMode, keyboard = false) => {
    if (row.area === "conflicted") {
      if (mode !== "single") return;

      clear();
    } else choose(changeKey(row), mode);

    if (mode === "single") {
      if (keyboard) void selectChange(row.change, row.area, false);
      else void selectChange(row.change, row.area);
    }
  };

  return (
    <section
      ref={ref}
      data-tour="changes"
      tabIndex={0}
      aria-label={t("changesPanel.workingFilesUpAndDownSelectFilesSpace")}
      className="app-surface-panel flex h-full min-h-0 flex-col"
      onKeyDown={(event) => {
        if (
          pending ||
          event.defaultPrevented ||
          event.altKey ||
          !(event.target instanceof HTMLElement) ||
          !event.currentTarget.contains(event.target) ||
          (event.target !== event.currentTarget && !event.target.closest("[data-change-list]"))
        )
          return;

        if (event.ctrlKey || event.metaKey) {
          if (event.key.toLowerCase() === "a" && !event.shiftKey) {
            event.preventDefault();
            updateSelection(keys);
          }

          return;
        }

        if (event.key === "Escape" && checked.size) {
          event.preventDefault();
          clear();
          return;
        }

        const currentRow = choices[currentIndex];

        if (event.key.toLowerCase() === "s" && !writing) {
          event.preventDefault();

          if (!checked.size) {
            if (
              event.target !== event.currentTarget ||
              !currentRow ||
              currentRow.area === "conflicted"
            )
              return;

            const action = currentRow.area === "staged" ? unstage : stage;
            void action([currentRow.change.path]);
            return;
          }

          const staged =
            !checkedStage.length || (checkedUnstage.length > 0 && currentRow?.area === "staged");
          const paths = staged ? checkedUnstage : checkedStage;

          if (paths.length > MAX_BATCH_PATHS) setActionError(t("changesPanel.batchLimit"));
          else void (staged ? unstage(paths) : stage(paths));

          return;
        }

        if (event.target === event.currentTarget && currentRow) {
          if (event.key === "Enter" && currentRow.area === "conflicted") {
            event.preventDefault();
            void selectChange(currentRow.change, currentRow.area);
            return;
          }

          if (event.key === " " && currentRow.area !== "conflicted") {
            event.preventDefault();
            choose(changeKey(currentRow), event.shiftKey ? "range" : "toggle");
            return;
          }
        }

        // Conflicts occupy the first rows and have no checkboxes.
        const first = event.shiftKey ? choices.length - keys.length : 0;
        const last = choices.length - 1;

        if (first > last) return;

        let index: number;
        switch (event.key) {
          case "ArrowDown":
            index = Math.max(first, Math.min(last, currentIndex + 1));
            break;
          case "ArrowUp":
            index = Math.max(first, currentIndex - 1);
            break;
          case "Home":
            index = first;
            break;
          case "End":
            index = last;
            break;
          default:
            return;
        }

        event.preventDefault();
        event.currentTarget.focus();
        selectFile(choices[index]!, event.shiftKey ? "range" : "single", true);
      }}
    >
      {repositoryId && workingFile?.id === repositoryId && (
        <WorkingFileDialog
          id={repositoryId}
          initialPath={workingFile.path}
          onClose={() => setWorkingFile(null)}
        />
      )}
      {repositoryId && mailboxId === repositoryId && (
        <MailboxDialog
          id={repositoryId}
          head={status?.branch.oid ?? ""}
          state={status?.workflow ?? null}
          enabled={mailbox}
          onClose={() => setMailboxId(null)}
        />
      )}
      <PanelHeader
        title={t("changesPanel.workingTree")}
        controls={{
          name: t("changesPanel.workingTreeLabel"),
          state: panel.state,
          onToggleMaximize: panel.toggleMaximize,
          onToggleCollapse: panel.toggleCollapse,
          collapseDirection: "right",
        }}
      >
        <div className="ml-auto flex shrink-0 items-center gap-3 text-xs">
          {pending ? (
            <Skeleton className="w-16" />
          ) : (
            <>
              {allCategories.staged.length > 0 && (
                <span
                  className="mono flex items-center gap-1 text-git-added"
                  title={t("changesPanel.stagedFiles", { length: allCategories.staged.length })}
                  aria-label={t("changesPanel.stagedFiles", {
                    length: allCategories.staged.length,
                  })}
                >
                  <PackageCheck size={14} aria-hidden="true" />
                  {allCategories.staged.length}
                </span>
              )}

              {allCategories.unstaged.length + allCategories.untracked.length > 0 && (
                <span
                  className="mono flex items-center gap-1 text-git-modified"
                  title={t("changesPanel.unstagedFiles", {
                    value1: allCategories.unstaged.length + allCategories.untracked.length,
                  })}
                  aria-label={t("changesPanel.unstagedFiles", {
                    value1: allCategories.unstaged.length + allCategories.untracked.length,
                  })}
                >
                  <Pencil size={14} aria-hidden="true" />
                  {allCategories.unstaged.length + allCategories.untracked.length}
                </span>
              )}
            </>
          )}
        </div>

        <IconButton
          size="xs"
          title={t("workingFile.title")}
          aria-label={t("workingFile.title")}
          icon={<Plus />}
          disabled={!repositoryId || pending || writing}
          onClick={() => repositoryId && setWorkingFile({ id: repositoryId, path: "" })}
        />
        {(mailbox || status?.workflow?.kind === "am") && (
          <Button
            size="sm"
            disabled={!repositoryId || pending || writing}
            onClick={() => setMailboxId(repositoryId)}
          >
            {t("mailbox.preview")}
          </Button>
        )}
        <IconButton
          size="xs"
          title={t("patch.apply")}
          aria-label={t("patch.apply")}
          icon={<FileDiff />}
          disabled={
            !repositoryId ||
            pending ||
            writing ||
            applyingPatch ||
            status?.capabilities?.write === false
          }
          onClick={async () => {
            if (!repositoryId) return;
            setApplyingPatch(true);
            try {
              const result = await window.eda.repository.applyPatch(repositoryId);
              if (!result.ok && useRepositoryStore.getState().repositoryId === repositoryId)
                setActionError(errorMessage(result.error));
            } catch (failure) {
              if (useRepositoryStore.getState().repositoryId === repositoryId)
                setActionError(errorMessage(failure));
            } finally {
              setApplyingPatch(false);
            }
          }}
        />
        <IconButton
          size="xs"
          onClick={() => {
            if (repositoryId) updateFiles({ mode: files.mode === "tree" ? "path" : "tree" });
          }}
          aria-pressed={grouped}
          aria-label={
            grouped
              ? t("changesPanel.showChangesAsAFlatList")
              : t("changesPanel.groupChangesByFolder")
          }
          title={grouped ? t("changesPanel.showAsAFlatList") : t("changesPanel.groupByFolder")}
          className={grouped ? "text-accent-text" : undefined}
          icon={<TreeIcon />}
        />
      </PanelHeader>

      <ChangeFilters files={files} onChange={updateFiles} />

      {discard && repositoryId === discard.repositoryId && (
        <DiscardDialog
          repositoryId={repositoryId}
          paths={discard.paths}
          onClose={() => setDiscard(null)}
        />
      )}

      {ignoredRepository && repositoryId === ignoredRepository && (
        <IgnoredFilesDialog
          repositoryId={repositoryId}
          onClose={() => setIgnoredRepository(null)}
        />
      )}

      {pending ? (
        <LoadingContent label={t("changesPanel.loadingWorkingFiles")} />
      ) : (
        <ChangeList
          rows={rows}
          files={files}
          current={choices[currentIndex]}
          checked={checked}
          writing={writing}
          truncated={truncated}
          totalChanges={status?.changes.length}
          onUpdateFiles={updateFiles}
          onSelectChange={selectFile}
          onStage={stage}
          onUnstage={unstage}
          onOpenMenu={(position, change, area) => {
            if (pending || !repositoryId) return;

            const batch = checked.has(`${area}:${change.path}`);

            setMenu({
              repositoryId,
              identityId,
              change,
              area,
              stagePaths: batch
                ? [...new Set(checkedStage)]
                : area === "unstaged" || area === "untracked"
                  ? [change.path]
                  : [],
              unstagePaths: batch ? checkedUnstage : area === "staged" ? [change.path] : [],
              stashPaths: batch
                ? [...new Set([...checkedStage, ...checkedUnstage])]
                : [change.path],
              x: position.x,
              y: position.y,
            });
          }}
        />
      )}

      <div className="flex h-8 shrink-0 items-center gap-1 overflow-x-auto whitespace-nowrap border-t border-border-subtle px-3 text-xs text-text-tertiary">
        {checked.size > 0 ? (
          <>
            {checkedStage.length > 0 && (
              <Button
                size="sm"
                variant="ghost"
                className="shrink-0 px-1"
                disabled={writing || !checkedStage.length || checkedStage.length > MAX_BATCH_PATHS}
                onClick={() => void stage(checkedStage)}
                aria-label={t("changesPanel.stageSelectedFiles", { length: checkedStage.length })}
                title={
                  checkedStage.length > MAX_BATCH_PATHS
                    ? t("changesPanel.batchLimit")
                    : t("changesPanel.stageSelectedFiles", { length: checkedStage.length })
                }
                icon={<Plus size={14} />}
              >
                {t("changesPanel.stage", { length: checkedStage.length })}
              </Button>
            )}

            {checkedUnstage.length > 0 && (
              <Button
                size="sm"
                variant="ghost"
                className="shrink-0 px-1"
                disabled={
                  writing || !checkedUnstage.length || checkedUnstage.length > MAX_BATCH_PATHS
                }
                onClick={() => void unstage(checkedUnstage)}
                aria-label={t("changesPanel.unstageSelectedFiles", {
                  length: checkedUnstage.length,
                })}
                title={
                  checkedUnstage.length > MAX_BATCH_PATHS
                    ? t("changesPanel.batchLimit")
                    : t("changesPanel.unstageSelectedFiles", { length: checkedUnstage.length })
                }
                icon={<Minus size={14} />}
              >
                {t("changesPanel.unstage", { length: checkedUnstage.length })}
              </Button>
            )}

            <IconButton
              size="xs"
              disabled={writing || !checkedStage.length || checkedStage.length > MAX_BATCH_PATHS}
              onClick={() => {
                if (repositoryId) setDiscard({ repositoryId, paths: [...new Set(checkedStage)] });
              }}
              aria-label={t("changesPanel.discardChangesInSelectedWorkingFiles", {
                length: checkedStage.length,
              })}
              title={t("changesPanel.discardSelectedWorkingFiles", {
                length: checkedStage.length,
              })}
              icon={<Trash2 size={14} />}
            />
          </>
        ) : null}

        <div className="ml-auto flex shrink-0 items-center gap-1">
          {checked.size > 0 && (
            <IconButton
              size="xs"
              onClick={clear}
              aria-label={t("changesPanel.clearSelection")}
              title={t("changesPanel.clearSelection")}
              icon={<X size={14} />}
            />
          )}

          {checked.size === 0 && (
            <IconButton
              size="xs"
              disabled={writing || (!categories.unstaged.length && !categories.untracked.length)}
              onClick={() => {
                if (repositoryId)
                  setDiscard({
                    repositoryId,
                    paths: [...categories.unstaged, ...categories.untracked].map(
                      (change) => change.path,
                    ),
                  });
              }}
              aria-label={
                files.query || files.status
                  ? t("changesPanel.discardShownFiles")
                  : t("changesPanel.discardAllFiles")
              }
              title={
                files.query || files.status
                  ? t("changesPanel.discardShown")
                  : t("changesPanel.discardAll")
              }
              icon={<Trash2 size={14} />}
            />
          )}

          <IconButton
            size="xs"
            aria-label={t("changesPanel.inspectIgnoredFiles")}
            title={t("changesPanel.openIgnoredFiles")}
            icon={<EyeOff size={14} />}
            onClick={() => {
              if (repositoryId) setIgnoredRepository(repositoryId);
            }}
          />

          <IconButton
            size="xs"
            aria-label={t("changesPanel.recovery")}
            title={t("changesPanel.openRecovery")}
            icon={<History size={14} />}
            onClick={() => {
              if (repositoryId) setDiscard({ repositoryId, paths: null });
            }}
          />
        </div>
      </div>

      {menu && !pending && menu.repositoryId === repositoryId && menu.identityId === identityId && (
        <ContextPopover
          role="menu"
          aria-label={t("changesPanel.workingFileActions")}
          onClose={() => setMenu(null)}
          className="w-56"
          position={menu}
        >
          <MenuItem
            onClick={() => {
              void selectChange(menu.change, menu.area);
              setMenu(null);
            }}
          >
            <FileDiff size={14} />
            {menu.area === "conflicted"
              ? t("changes.changeRows.resolveConflict", { path: menu.change.path })
              : t("changesPanel.inspectFile")}
          </MenuItem>

          <MenuItem
            onClick={() => {
              setWorkingFile({ id: menu.repositoryId, path: menu.change.path });
              setMenu(null);
            }}
          >
            {t("workingFile.title")}
          </MenuItem>
          {menu.stagePaths.length > 0 && (
            <MenuItem
              disabled={writing || menu.stagePaths.length > MAX_BATCH_PATHS}
              onClick={() => {
                void stage(menu.stagePaths);
                setMenu(null);
              }}
            >
              <Plus size={14} />
              {t("changesPanel.stageSelectedFiles", { length: menu.stagePaths.length })}
            </MenuItem>
          )}

          {menu.unstagePaths.length > 0 && (
            <MenuItem
              disabled={writing || menu.unstagePaths.length > MAX_BATCH_PATHS}
              onClick={() => {
                void unstage(menu.unstagePaths);
                setMenu(null);
              }}
            >
              <Minus size={14} />
              {t("changesPanel.unstageSelectedFiles", { length: menu.unstagePaths.length })}
            </MenuItem>
          )}

          {menu.area !== "conflicted" && (
            <MenuItem
              disabled={
                writing ||
                !!status?.workflow ||
                status?.branch.unborn ||
                menu.stashPaths.length > MAX_BATCH_PATHS
              }
              onClick={() => {
                void stash(menu.stashPaths);
                setMenu(null);
              }}
            >
              <Archive size={14} />
              {menu.stashPaths.length === 1
                ? t("changesPanel.stashFile")
                : t("changesPanel.stashSelectedFiles", { length: menu.stashPaths.length })}
            </MenuItem>
          )}

          <MenuItem
            onClick={() => {
              setWorkingFile({ id: menu.repositoryId, path: menu.change.path });
              setMenu(null);
            }}
          >
            {t("workingFile.title")}
          </MenuItem>
          {menu.stagePaths.length > 0 && (
            <MenuItem
              danger
              disabled={writing || menu.stagePaths.length > MAX_BATCH_PATHS}
              onClick={() => {
                setDiscard({ repositoryId: menu.repositoryId, paths: menu.stagePaths });
                setMenu(null);
              }}
            >
              <Trash2 size={14} />
              {t("changesPanel.discardSelectedChanges")}
            </MenuItem>
          )}

          <MenuSubmenu label={t("common.copy")} icon={<Copy size={14} aria-hidden="true" />}>
            <MenuItem
              onClick={() => {
                void copyText(menu.change.path).catch(() =>
                  setActionError(t("copyButton.clipboardCopyFailed")),
                );

                setMenu(null);
              }}
            >
              <FileIcon size={14} aria-hidden="true" />
              {t("changesPanel.filePath")}
            </MenuItem>
          </MenuSubmenu>
        </ContextPopover>
      )}

      <ErrorDialog onDismiss={() => setActionError(null)}>{actionError}</ErrorDialog>
    </section>
  );
}
