import { useId, useMemo, useState, type ReactNode } from "react";
import { t } from "@shared/i18n";
import { GIT_FILE_MODE, isRegularFileMode } from "@shared/repository/git-file-mode";
import type { ConflictPreview, ResolveConflictRequest } from "@shared/workflows/workflow";
import { PanelHeader } from "../../components/layout/PanelHeader";
import { Button, CopyButton, Dialog, StateMessage } from "../../components/ui/index";
import {
  BranchIcon,
  FileIcon,
  GitMergeIcon,
  Trash2Icon,
  type LucideIcon,
} from "../../components/ui/icons";
import { CodeTokens } from "../../components/ui/display/CodeTokens";
import { TabTrigger, navigateTabList } from "../../components/ui/display/TabTrigger";
import { VirtualRows } from "../../components/ui/display/VirtualRows";
import { highlightLine } from "../../repository/code-highlight";
import type { ConflictSide } from "./conflict-text";

type Choice = ResolveConflictRequest["choice"];
type FileVersions = Pick<
  ConflictPreview,
  "path" | "base" | "current" | "incoming" | "output" | "outputKind"
>;

export function canEditConflict(preview: FileVersions) {
  return (
    preview.output !== null &&
    [preview.current, preview.incoming].every((value) => !value || isRegularFileMode(value.mode))
  );
}

export function hasSubmoduleConflict(preview: FileVersions) {
  return [preview.base, preview.current, preview.incoming].some(
    (value) => value?.mode === GIT_FILE_MODE.submodule,
  );
}

function SourcePreview({ text, label }: { text: string; label: string }) {
  const lines = useMemo(() => {
    const lines = text.split(/\r\n|\r|\n/);
    if (lines.at(-1) === "") lines.pop();
    return lines;
  }, [text]);
  return (
    <VirtualRows
      ariaLabel={label}
      className="app-surface-code min-h-0 flex-1 bg-bg-inset"
      items={lines}
      rowHeight={24}
      renderRow={(line, index) => (
        <div key={index} className="selectable flex h-6 items-center gap-3 px-3 font-mono text-xs">
          <span
            aria-hidden="true"
            className="select-none text-right tabular-nums text-text-tertiary"
            style={{ width: `${String(lines.length).length}ch` }}
          >
            {index + 1}
          </span>
          <code className="whitespace-pre">
            <CodeTokens tokens={highlightLine(line)} />
          </code>
        </div>
      )}
    />
  );
}

function FilePreview({
  choice,
  preview,
}: {
  choice: Exclude<Choice, "text"> | "base";
  preview: FileVersions;
}) {
  const version = choice === "worktree" || choice === "delete" ? null : preview[choice];
  const title = choice === "base" ? preview.path : t("conflicts.resultFile");
  const working = choice === "worktree";
  const text = working ? preview.output : version?.text;
  const deleted = working ? preview.outputKind === "missing" : !version;
  let message: string | undefined;
  let detail: ReactNode;

  if (working && preview.outputKind === "directory") {
    message = t("conflicts.directoryObstruction");
  } else if (deleted) {
    message = t("conflicts.deletionResult", { path: preview.path });
  } else if (version?.mode === GIT_FILE_MODE.submodule) {
    message = t("conflicts.submoduleCommit", { oid: version.oid });
  } else if (version?.mode === GIT_FILE_MODE.symlink && text != null) {
    message = t("conflicts.linkTarget");
    detail = <code className="selectable whitespace-pre-wrap">{text}</code>;
  } else if (text == null) {
    message = working ? t("conflicts.keepDiskContents") : t("conflicts.binaryPreview");
    if (working && preview.outputKind === "file") detail = t("conflicts.binaryPreview");
  } else if (text === "") {
    message = t("conflicts.emptyFile");
  }

  return (
    <>
      <PanelHeader title={title}>
        <div className="ml-auto flex min-w-0 items-center gap-3 text-xs text-text-tertiary">
          {version && version.mode !== GIT_FILE_MODE.submodule && (
            <>
              <span>{t("diff.binary.bytes", { bytes: version.bytes })}</span>
              <code title={version.oid}>{version.oid.slice(0, 8)}</code>
            </>
          )}
          {text && <CopyButton size="icon-xs" value={text} />}
        </div>
      </PanelHeader>
      {message ? (
        <StateMessage
          className="app-surface-code min-h-24 flex-1 bg-bg-inset"
          tone="info"
          title={message}
          description={detail}
        />
      ) : (
        <SourcePreview text={text ?? ""} label={title} />
      )}
    </>
  );
}

export function ConflictResultView({
  preview,
  sides,
  choice,
  onChoose,
  busy = false,
  tools,
  notices,
  children,
}: {
  preview: FileVersions;
  sides: Record<ConflictSide | "base", string>;
  choice: Choice;
  onChoose: (value: Choice) => void;
  busy?: boolean;
  tools?: ReactNode;
  notices?: ReactNode;
  children: ReactNode;
}) {
  const id = useId();
  const [showBase, setShowBase] = useState(false);
  const tabs: { value: Choice; label: string; Icon: LucideIcon; color?: string; title?: string }[] =
    [];
  if (canEditConflict(preview))
    tabs.push({ value: "text", label: t("conflicts.editableResult"), Icon: GitMergeIcon });

  for (const side of ["current", "incoming"] as const) {
    const name = sides[side].toLowerCase();
    tabs.push({
      value: side,
      label: preview[side] ? sides[side] : t("conflicts.acceptDeletion", { side: name }),
      title: t(preview[side] ? "conflicts.useWhole" : "conflicts.acceptDeletion", { side: name }),
      Icon: BranchIcon,
      color: side === "current" ? "text-git-added" : "text-git-renamed",
    });
  }

  if (!hasSubmoduleConflict(preview))
    tabs.push({ value: "worktree", label: t("conflicts.workingFile"), Icon: FileIcon });
  tabs.push({ value: "delete", label: t("conflicts.deletePath"), Icon: Trash2Icon });

  return (
    <>
      <div className="merge-toolbar flex shrink-0 flex-wrap items-center gap-x-3 border-b border-border-subtle bg-bg-surface px-2">
        <div
          role="tablist"
          aria-label={t("conflicts.resolution")}
          onKeyDown={navigateTabList}
          className="flex min-w-0 max-w-full items-center overflow-x-auto"
        >
          {tabs.map((tab) => (
            <TabTrigger
              key={tab.value}
              id={`${id}-${tab.value}`}
              aria-controls={id}
              selected={choice === tab.value}
              tabIndex={choice === tab.value ? 0 : -1}
              title={tab.title}
              disabled={busy}
              className="min-h-9 shrink-0 whitespace-nowrap"
              onClick={() => onChoose(tab.value)}
            >
              <tab.Icon size={13} aria-hidden="true" className={tab.color} />
              {tab.label}
            </TabTrigger>
          ))}
        </div>
        <div className="ml-auto flex items-center gap-1 py-0.5">
          {preview.base && (
            <Button
              size="sm"
              variant="quiet"
              aria-haspopup="dialog"
              title={sides.base}
              onClick={() => setShowBase(true)}
            >
              {t("conflicts.viewBase")}
            </Button>
          )}
          {tools}
        </div>
      </div>
      {notices}
      <div
        id={id}
        role="tabpanel"
        aria-labelledby={`${id}-${choice}`}
        className="flex min-h-32 min-w-0 flex-1 flex-col"
      >
        {choice === "text" ? (
          children
        ) : (
          <FilePreview key={choice} preview={preview} choice={choice} />
        )}
      </div>
      {showBase && preview.base && (
        <Dialog title={sides.base} size="xl" onClose={() => setShowBase(false)}>
          <div className="flex h-[min(55vh,32rem)] min-w-0 flex-col">
            <FilePreview preview={preview} choice="base" />
          </div>
        </Dialog>
      )}
    </>
  );
}
