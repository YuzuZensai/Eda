import { useMemo, useState } from "react";
import { t } from "@shared/i18n";
import { CollapsiblePanel } from "../../components/layout/CollapsiblePanel";
import { PanelHeader } from "../../components/layout/PanelHeader";
import type { PanelControlsProps } from "../../components/layout/PanelControls";
import { Button, ButtonBase, CheckboxControl } from "../../components/ui/index";
import { cx } from "../../components/ui/cx";
import { CodeTokens } from "../../components/ui/display/CodeTokens";
import { VirtualRows } from "../../components/ui/display/VirtualRows";
import {
  BranchIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  CircleCheckIcon,
  CircleDashedIcon,
} from "../../components/ui/icons";
import { highlightLine } from "../../repository/code-highlight";
import {
  conflictComparison,
  type ConflictBlock,
  type ConflictSide,
  type ConflictText,
} from "./conflict-text";

const SIDES = ["current", "incoming"] as const;

function CodeCell({
  text,
  number,
  side,
  label,
  checked,
  disabled,
  onToggle,
  empty,
}: {
  text: string | undefined;
  number: number;
  side: ConflictSide;
  label: string;
  checked?: boolean;
  disabled: boolean;
  onToggle?: () => void;
  empty?: boolean;
}) {
  const Tag = onToggle && text !== undefined ? "label" : "div";
  return (
    <Tag
      className={cx(
        "flex min-h-6 min-w-0 items-start gap-2 border-l-2 px-2 py-0.5 font-mono text-xs leading-5",
        !onToggle && "selectable border-l-transparent",
        onToggle !== undefined &&
          (side === "current"
            ? "border-l-git-added bg-git-added/10"
            : "border-l-git-renamed bg-git-renamed/10"),
        checked && (side === "current" ? "bg-git-added/25" : "bg-git-renamed/25"),
        Tag === "label" &&
          "cursor-pointer hover:brightness-110 focus-within:outline-1 focus-within:-outline-offset-1 focus-within:outline-accent",
      )}
    >
      {onToggle && text !== undefined ? (
        <CheckboxControl
          className="self-start"
          aria-label={t("conflicts.includeLine", { side: label, line: number })}
          aria-description={text.trimEnd()}
          checked={!!checked}
          disabled={disabled}
          onChange={onToggle}
        />
      ) : (
        <span className="w-6 shrink-0" aria-hidden="true" />
      )}
      <span
        aria-hidden="true"
        className="min-w-[3ch] shrink-0 select-none text-right tabular-nums text-text-tertiary"
      >
        {text !== undefined && number}
      </span>
      {text !== undefined && (
        <code className="min-w-0 whitespace-pre-wrap [overflow-wrap:anywhere]">
          <CodeTokens tokens={highlightLine(text.replace(/\r?\n$/, ""))} />
        </code>
      )}
      {empty && (
        <span className="font-sans italic text-text-tertiary">{t("conflicts.emptySide")}</span>
      )}
    </Tag>
  );
}

export function ConflictComparison({
  parts,
  blocks,
  index,
  busy,
  sides,
  labels,
  panels,
  onChoose,
  onToggle,
  onReopen,
}: {
  parts: ConflictText;
  blocks: ConflictBlock[];
  index: number;
  busy: boolean;
  sides: Record<ConflictSide, string>;
  labels: Record<ConflictSide, string | undefined>;
  panels: Record<ConflictSide, PanelControlsProps & { onToggleCollapse: () => void }>;
  onChoose: (chunk: number, side: ConflictSide | "both") => void;
  onToggle: (chunk: number, side: ConflictSide, line: number) => void;
  onReopen: (chunk: number) => void;
}) {
  const [expanded, setExpanded] = useState<ReadonlySet<number>>(() => new Set());
  const visible = SIDES.filter((side) => panels[side].state !== "collapsed");
  const singleSide = visible.length === 1 ? visible[0] : undefined;
  const { rows, headers } = useMemo(
    () => conflictComparison(parts, expanded, singleSide),
    [parts, expanded, singleSide],
  );
  // Line choices change the content without invalidating measured row heights.
  const rowNumbers = useMemo(() => Array.from({ length: rows.length }, (_, i) => i), [rows.length]);
  const header = headers[index] ?? 0;
  const folded = visible.length === 0;
  const columns = SIDES.map((side) =>
    !folded && panels[side].state === "collapsed" ? "var(--panel-rail-size)" : "minmax(0, 1fr)",
  ).join(" ");

  return (
    <section
      aria-label={t("conflicts.compareChanges")}
      className="merge-comparison app-canvas grid h-full w-full min-h-0 min-w-0 overflow-hidden bg-bg-inset"
      style={{
        gridTemplateColumns: columns,
        gridTemplateRows: folded ? "1fr" : "auto minmax(0, 1fr)",
      }}
    >
      {SIDES.map((side, i) => {
        const panel = panels[side];
        const collapsed = panel.state === "collapsed";
        return (
          <div
            key={side}
            style={{ gridColumn: i + 1, gridRow: collapsed && !folded ? "1 / -1" : "1" }}
            className={cx(
              "app-canvas min-h-0 min-w-0 overflow-hidden bg-bg-surface",
              side === "current"
                ? "[--merge-side-color:var(--git-added)]"
                : "[--merge-side-color:var(--git-renamed)]",
              side === "current" && visible.length === 2 && "border-e border-border-default",
            )}
          >
            <CollapsiblePanel
              name={sides[side]}
              collapsed={collapsed}
              horizontal={folded}
              side={folded || side === "current" ? "right" : "left"}
              onExpand={panel.onToggleCollapse}
            >
              <PanelHeader
                controls={panel}
                title={sides[side]}
                leading={
                  <BranchIcon
                    size={14}
                    aria-hidden="true"
                    className={cx(
                      "shrink-0",
                      side === "current" ? "text-git-added" : "text-git-renamed",
                    )}
                  />
                }
              >
                <span
                  className="mr-auto min-w-0 truncate font-mono text-xs text-text-tertiary"
                  title={labels[side]}
                >
                  {labels[side]}
                </span>
              </PanelHeader>
            </CollapsiblePanel>
          </div>
        );
      })}

      <div
        hidden={folded}
        className="min-h-0 min-w-0"
        style={{
          gridRow: 2,
          gridColumn: visible.length === 2 ? "1 / -1" : SIDES.indexOf(visible[0] ?? "current") + 1,
        }}
      >
        <VirtualRows
          items={rowNumbers}
          ariaLabel={t("conflicts.comparisonLines")}
          rowHeight={24}
          measureRows
          horizontalScroll={false}
          revealIndex={Math.max(0, header - 2)}
          revealKey={`${index}-${singleSide ?? "both"}`}
          revealAlign="start"
          className="app-surface-content h-full min-h-0"
          renderRow={(number) => {
            const row = rows[number]!;
            if (row.kind === "fold") {
              const open = expanded.has(row.partIndex);
              const Icon = open ? ChevronDownIcon : ChevronRightIcon;
              return (
                <ButtonBase
                  aria-expanded={open}
                  className="merge-toolbar flex h-6 w-full items-center gap-2 bg-bg-surface px-3 text-xs text-text-secondary hover:text-text-primary"
                  onClick={() =>
                    setExpanded((previous) => {
                      const next = new Set(previous);
                      if (!next.delete(row.partIndex)) next.add(row.partIndex);
                      return next;
                    })
                  }
                >
                  <Icon size={12} aria-hidden="true" />
                  {t(open ? "diff.options.hideRegion" : "diff.options.showRegion", {
                    count: row.count,
                  })}
                </ButtonBase>
              );
            }

            if (row.kind === "header") {
              const resolved = !!blocks[row.chunk]?.selection;
              const title = t("conflicts.chunkTitle", { number: row.chunk + 1 });
              const StatusIcon = resolved ? CircleCheckIcon : CircleDashedIcon;
              return (
                <div
                  role="group"
                  aria-label={title}
                  aria-current={index === row.chunk || undefined}
                  className="merge-chunk app-surface-chrome flex flex-wrap items-center gap-x-2 gap-y-1 border-y border-s-2 border-border-default border-s-transparent bg-bg-surface px-3 py-1 text-xs aria-current:border-s-accent aria-current:bg-bg-raised"
                >
                  <h4 className="flex items-center gap-1.5 font-semibold">
                    <StatusIcon
                      size={14}
                      className={resolved ? "text-git-added" : "text-git-modified"}
                      aria-hidden="true"
                    />
                    {title}
                  </h4>
                  {SIDES.map((side) => (
                    <Button
                      key={side}
                      size="sm"
                      disabled={busy}
                      aria-label={t("conflicts.use", { value1: sides[side].toLowerCase() })}
                      onClick={() => onChoose(row.chunk, side)}
                    >
                      {t(side === "current" ? "conflicts.useCurrent" : "conflicts.useIncoming")}
                    </Button>
                  ))}
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={busy}
                    onClick={() => onChoose(row.chunk, "both")}
                  >
                    {t("conflicts.useBoth")}
                  </Button>
                  {resolved && (
                    <Button
                      size="sm"
                      variant="quiet"
                      disabled={busy}
                      onClick={() => onReopen(row.chunk)}
                    >
                      {t("conflicts.reopen")}
                    </Button>
                  )}
                  <span className="ml-auto text-text-secondary">
                    {t(resolved ? "conflicts.resolved" : "conflicts.unresolved")}
                  </span>
                </div>
              );
            }
            return (
              <div
                className={cx(
                  "grid divide-x divide-border-subtle",
                  visible.length === 2 && "grid-cols-2",
                )}
              >
                {visible.map((side) => {
                  if (row.kind === "context")
                    return (
                      <CodeCell
                        key={side}
                        side={side}
                        label={sides[side]}
                        text={row.text}
                        number={row[side]}
                        disabled={busy}
                      />
                    );
                  const block = blocks[row.chunk]!;
                  return (
                    <CodeCell
                      key={side}
                      side={side}
                      label={sides[side]}
                      text={block[side][row.offset]}
                      number={row[side]}
                      checked={!!block.selection?.[side][row.offset]}
                      disabled={busy}
                      empty={row.offset === 0 && !block[side].length}
                      onToggle={() => onToggle(row.chunk, side, row.offset)}
                    />
                  );
                })}
              </div>
            );
          }}
        />
      </div>
    </section>
  );
}
