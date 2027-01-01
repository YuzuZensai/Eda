import { useEffect, useId, useRef, useState } from "react";
import { t } from "@shared/i18n";
import { CollapsiblePanel } from "../../components/layout/CollapsiblePanel";
import { PanelHeader } from "../../components/layout/PanelHeader";
import type { PanelControlsProps } from "../../components/layout/PanelControls";
import { Split } from "../../components/layout/Split";
import { useLayoutTransition } from "../../components/layout/hooks/useLayoutTransition";
import { Button, IconButton, Textarea } from "../../components/ui/index";
import { ChevronDownIcon, ChevronUpIcon } from "../../components/ui/icons";
import { useCodeHighlights } from "../../components/ui/forms/useCodeHighlights";
import { ConflictComparison } from "./ConflictComparison";
import { revisionLabel } from "../../repository/reference-label";
import { useRepositoryStore } from "../../stores/repository-store";
import {
  applyConflictEdit,
  blockOutput,
  conflictOutput,
  readConflictText,
  type ConflictSide,
  type ConflictText,
  type LineSelection,
} from "./conflict-text";

type Pane = ConflictSide | "output";

export function ConflictBlockEditor({
  parts,
  onChange,
  markerSize,
  manual,
  onManualChange,
  busy,
  markers,
  sides,
  branch,
  persistSplit = true,
}: {
  parts: ConflictText;
  onChange: (value: ConflictText) => void;
  markerSize: number;
  manual: boolean;
  onManualChange: (enabled: boolean) => void;
  busy: boolean;
  markers: boolean;
  sides: Record<ConflictSide, string>;
  branch: string | undefined;
  persistSplit?: boolean;
}) {
  const transition = useLayoutTransition();
  const [collapsed, setCollapsed] = useState({ current: false, incoming: false, output: false });
  const [maximized, setMaximized] = useState<Pane | null>(null);
  const editorId = useId();
  const editor = useRef<HTMLTextAreaElement>(null);
  const blocks = parts.filter((part) => typeof part !== "string");
  const [position, setPosition] = useState(() =>
    Math.max(
      0,
      blocks.findIndex((part) => !part.selection),
    ),
  );
  const [undo, setUndo] = useState<{ parts: ConflictText; position: number } | null>(null);
  const index = Math.min(position, Math.max(0, blocks.length - 1));
  const block = blocks[index];
  const undecided = blocks.some((part) => !part.selection);
  const showMarkers = manual || !undecided;
  const output = conflictOutput(parts, showMarkers);
  const before = block ? conflictOutput(parts.slice(0, parts.indexOf(block)), showMarkers) : "";
  const start = before.replace(/\r\n?/g, "\n").length;
  const chunkLength = block ? blockOutput(block, showMarkers).replace(/\r\n?/g, "\n").length : 0;
  useCodeHighlights(editor, output, { start, end: start + chunkLength });

  const incoming = useRepositoryStore((state) =>
    revisionLabel(state.pages, block?.labels.incoming ?? ""),
  );
  const labels = {
    current: block?.labels.current === "HEAD" ? (branch ?? "HEAD") : block?.labels.current,
    incoming,
  };

  const controls = (
    pane: Pane,
    name: string,
    collapseDirection: PanelControlsProps["collapseDirection"],
  ) => {
    const maximizedPane = block ? maximized : null;
    const hidden = maximizedPane ? maximizedPane !== pane : collapsed[pane];
    let state: PanelControlsProps["state"] = "normal";
    if (hidden) state = "collapsed";
    else if (maximizedPane === pane) state = "maximized";
    return {
      name,
      state,
      collapseDirection,
      onToggleCollapse: () =>
        transition(() => {
          setMaximized(null);
          setCollapsed((previous) => ({ ...previous, [pane]: !hidden }));
        }),
      ...(block && {
        onToggleMaximize: () =>
          transition(() => {
            setMaximized((previous) => (previous === pane ? null : pane));
          }),
      }),
    };
  };
  const panels = {
    current: controls("current", sides.current, "left"),
    incoming: controls("incoming", sides.incoming, "right"),
  };
  const outputPanel = controls("output", t("conflicts.resolvedOutput"), "down");
  const outputCollapsed = outputPanel.state === "collapsed";
  const comparisonCollapsed =
    !block || (panels.current.state === "collapsed" && panels.incoming.state === "collapsed");

  const railHeight = block ? "h-[calc(var(--panel-rail-size)*2)]" : "h-(--panel-rail-size)";
  let collapsedSplit: "first" | "second" | undefined;
  if (comparisonCollapsed) collapsedSplit = "first";
  else if (outputCollapsed) collapsedSplit = "second";

  useEffect(() => {
    const field = editor.current;
    if (!field || !block) return;
    const line = before.split("\n").length - 1;
    field.scrollTop = line * parseFloat(getComputedStyle(field).lineHeight);
    if (manual) {
      field.setSelectionRange(start, start);
      field.focus({ preventScroll: true });
    }
  }, [index, manual]);

  const choose = (chunk: number, selection: LineSelection | null, advance: boolean) => {
    const block = blocks[chunk];
    if (!block) return;
    setUndo({ parts, position: chunk });
    onChange(parts.map((part) => (part === block ? { ...block, selection } : part)));
    if (advance) {
      const next = blocks.findIndex((part, i) => i > chunk && !part.selection);
      const first = blocks.findIndex((part, i) => i < chunk && !part.selection);
      if (next >= 0 || first >= 0) {
        setPosition(next >= 0 ? next : first);
        return;
      }
    }
    setPosition(chunk);
  };

  const chooseSide = (chunk: number, side: ConflictSide | "both") => {
    const block = blocks[chunk];
    if (!block) return;
    choose(
      chunk,
      {
        current: block.current.map(() => side !== "incoming"),
        incoming: block.incoming.map(() => side !== "current"),
      },
      true,
    );
  };

  const toggle = (chunk: number, side: ConflictSide, line: number) => {
    const block = blocks[chunk];
    if (!block) return;
    const selected = block.selection ?? { current: [], incoming: [] };
    const picked = [...selected[side]];
    picked[line] = !picked[line];
    const next = { ...selected, [side]: picked };
    choose(chunk, next.current.some(Boolean) || next.incoming.some(Boolean) ? next : null, false);
  };

  return (
    <>
      {block && (
        <div className="merge-toolbar flex min-h-7 shrink-0 flex-wrap items-center gap-2 border-b border-border-subtle bg-bg-surface px-3 py-0.5 text-xs text-text-secondary">
          <span role="status" className="mr-auto">
            {t("conflicts.chosenChanges", {
              chosen: blocks.filter((part) => part.selection).length,
              total: blocks.length,
            })}
          </span>
          {blocks.length > 1 && (
            <div className="flex items-center gap-1">
              <span className="text-text-secondary" aria-live="polite">
                {t("conflicts.blockPosition", { position: index + 1, total: blocks.length })}
              </span>
              <IconButton
                size="xs"
                disabled={busy || index === 0}
                title={t("conflicts.previous")}
                aria-label={t("conflicts.previous")}
                icon={<ChevronUpIcon size={14} />}
                onClick={() => setPosition(index - 1)}
              />
              <IconButton
                size="xs"
                disabled={busy || index + 1 >= blocks.length}
                title={t("common.next")}
                aria-label={t("common.next")}
                icon={<ChevronDownIcon size={14} />}
                onClick={() => setPosition(index + 1)}
              />
            </div>
          )}
          {undo && (
            <Button
              size="sm"
              variant="quiet"
              disabled={busy}
              onClick={() => {
                onChange(undo.parts);
                setPosition(undo.position);
                setUndo(null);
              }}
            >
              {t("conflicts.undoChoice")}
            </Button>
          )}
        </div>
      )}

      <Split
        direction="vertical"
        storageKey="eda.layout.merge-output"
        persist={persistSplit}
        label={t("conflicts.resizeOutput")}
        defaultFraction={0.62}
        minFirst={128}
        minSecond={104}
        className={
          comparisonCollapsed && outputCollapsed ? `${railHeight} shrink-0` : "min-h-32 flex-1"
        }
        collapsed={collapsedSplit}
        collapsedSize={block ? "var(--panel-rail-size)" : "0px"}
        first={
          block && (
            <ConflictComparison
              parts={parts}
              blocks={blocks}
              index={index}
              busy={busy}
              sides={sides}
              labels={labels}
              panels={panels}
              onChoose={chooseSide}
              onToggle={toggle}
              onReopen={(chunk) => choose(chunk, null, false)}
            />
          )
        }
        second={
          <CollapsiblePanel
            collapsed={outputCollapsed}
            name={outputPanel.name}
            onExpand={outputPanel.onToggleCollapse}
            horizontal
          >
            <section className="app-surface-panel flex h-full min-h-0 flex-col">
              <PanelHeader
                title={<label htmlFor={editorId}>{outputPanel.name}</label>}
                controls={outputPanel}
              >
                <span className="ml-auto" />
                {undecided && (
                  <Button
                    size="sm"
                    variant="quiet"
                    disabled={busy}
                    aria-pressed={manual}
                    onClick={() => onManualChange(!manual)}
                  >
                    {t(manual ? "conflicts.showPreview" : "conflicts.editMarkers")}
                  </Button>
                )}
              </PanelHeader>
              <Textarea
                id={editorId}
                ref={editor}
                wrap="off"
                spellCheck={false}
                disabled={busy}
                readOnly={!showMarkers}
                value={output.replaceAll("\r\n", "\n")}
                placeholder={undecided ? t("conflicts.chooseLines") : undefined}
                onChange={(event) => {
                  setUndo(null);
                  onChange(
                    readConflictText(applyConflictEdit(output, event.target.value), markerSize),
                  );
                }}
                surface="base"
                className="app-surface-code min-h-0 flex-1 resize-none! rounded-none! border-0 font-mono focus-visible:-outline-offset-2"
              />
            </section>
          </CollapsiblePanel>
        }
      />

      {markers && (
        <p className="px-3 py-1 text-xs text-git-modified">
          {t(showMarkers ? "conflicts.markersRemain" : "conflicts.markersHidden")}
        </p>
      )}
    </>
  );
}
