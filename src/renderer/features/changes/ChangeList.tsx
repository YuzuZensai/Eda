import type { FileView } from "@shared/preferences/file-view";
import { t } from "@shared/i18n";

import type { RepositoryChange } from "@shared/repository/repository-read";
import type { ChangeArea } from "../../stores/repository-store";
import { VirtualRows } from "../../components/ui/display/VirtualRows";
import { ChangeRow, DirectoryRow, type ContextMenuPosition } from "./ChangeRows";
import {
  CHANGE_AREA_LABELS,
  changeKey,
  changeTreePaths,
  type ChangeFileRow,
  type ChangeListRow,
  type ChangeSelectionMode,
} from "./change-list-model";
import { Button, TextButton } from "../../components/ui/index";

export function ChangeList({
  rows,
  files,
  current,
  checked,
  writing,
  truncated,
  totalChanges,
  onUpdateFiles,
  onSelectChange,
  onStage,
  onUnstage,
  onOpenMenu,
}: {
  rows: ChangeListRow[];
  files: FileView;
  current: ChangeFileRow | undefined;
  checked: ReadonlySet<string>;
  writing: boolean;
  truncated: boolean;
  totalChanges: number | undefined;
  onUpdateFiles: (change: Partial<FileView>) => void;
  onSelectChange: (row: ChangeFileRow, mode: ChangeSelectionMode) => void;
  onStage: (paths: string[]) => void;
  onUnstage: (paths: string[]) => void;
  onOpenMenu?: (position: ContextMenuPosition, change: RepositoryChange, area: ChangeArea) => void;
}) {
  const collapsedDirs = new Set(files.collapsed);
  const toggleDirectory = (path: string) => {
    const next = new Set(collapsedDirs);
    if (!next.delete(path)) next.add(path);
    onUpdateFiles({ collapsed: [...next] });
  };

  return (
    <div data-change-list className="min-h-0 flex-1 py-1">
      {rows.length === 0 && totalChanges !== 0 && (
        <p className="px-3 py-4 text-xs text-text-tertiary">
          {t("changes.changeList.noFilesMatchTheCurrentFilters")}
          <TextButton onClick={() => onUpdateFiles({ query: "", status: "" })}>
            {t("changes.changeList.clearFilters")}
          </TextButton>
        </p>
      )}
      {totalChanges === 0 && (
        <p className="px-3 py-4 text-xs text-text-tertiary">
          {t("changes.changeList.workingTreeClean")}
        </p>
      )}
      {rows.length > 0 && (
        <VirtualRows
          ariaLabel={t("changes.changeList.changedFiles")}
          horizontalScroll={false}
          revealIndex={current ? rows.indexOf(current) : -1}
          items={rows}
          rowHeight={36}
          className="h-full"
          renderRow={(row, index) =>
            row.kind === "heading" ? (
              <div
                key={`${row.area}:${index}`}
                className="flex h-9 items-center gap-2 px-3 text-xs font-semibold text-text-tertiary"
              >
                <span>{t(CHANGE_AREA_LABELS[row.area])}</span>
                <span className="mono">{row.changes.length}</span>
                {row.area !== "conflicted" && (
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={writing}
                    data-tour={row.area === "unstaged" ? "stage-all" : undefined}
                    onClick={() =>
                      void (row.area === "staged"
                        ? onUnstage(row.changes.map((c) => c.path))
                        : onStage(row.changes.map((c) => c.path)))
                    }
                    className="ml-auto"
                  >
                    {row.area === "staged"
                      ? t("changes.changeList.unstageAll")
                      : t("changes.changeList.stageAll")}
                  </Button>
                )}
              </div>
            ) : row.kind === "directory" ? (
              <DirectoryRow
                key={`${row.area}:dir:${row.node.path}`}
                node={row.node}
                depth={row.depth}
                writing={writing}
                collapsed={collapsedDirs.has(`${row.area}:${row.node.path}`)}
                onToggle={() => toggleDirectory(`${row.area}:${row.node.path}`)}
                onToggleStage={() => {
                  const paths = changeTreePaths(row.node);
                  void (row.area === "staged" ? onUnstage(paths) : onStage(paths));
                }}
                stageable={row.area !== "conflicted"}
                staged={row.area === "staged"}
              />
            ) : (
              <ChangeRow
                key={changeKey(row)}
                change={row.change}
                area={row.area}
                depth={row.depth}
                showDirectory={files.mode === "path"}
                checked={checked.has(changeKey(row))}
                writing={writing}
                selected={current === row}
                onOpenMenu={(position) => onOpenMenu?.(position, row.change, row.area)}
                onSelect={(mode) => onSelectChange(row, mode)}
                onToggleStage={() =>
                  void (row.area === "staged"
                    ? onUnstage([row.change.path])
                    : onStage([row.change.path]))
                }
              />
            )
          }
        />
      )}
      {truncated && (
        <p className="px-3 py-2 text-xs text-git-modified">
          {t("changes.changeList.onlyTheFirst5000ChangesAreRetained")}
        </p>
      )}
    </div>
  );
}
