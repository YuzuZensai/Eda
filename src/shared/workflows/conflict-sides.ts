import { t } from "@shared/i18n";
import type { WorkflowKind } from "./workflow";

export function conflictSides(kind?: WorkflowKind) {
  switch (kind) {
    case "rebase":
      return {
        base: t("shared.conflictSides.parentOfTheReplayedCommit"),
        current: t("shared.conflictSides.rebasedHistorySoFar"),
        incoming: t("shared.conflictSides.replayedCommit"),
      };
    case "cherry-pick":
      return {
        base: t("shared.conflictSides.parentOfThePickedCommit"),
        current: t("shared.conflictSides.destinationHistory"),
        incoming: t("shared.conflictSides.pickedCommit"),
      };
    case "revert":
      return {
        base: t("shared.conflictSides.commitBeingReverted"),
        current: t("shared.conflictSides.currentHistory"),
        incoming: t("shared.conflictSides.stateBeforeRevertedChange"),
      };
    case "stash":
      return {
        base: t("shared.conflictSides.originalStashBase"),
        current: t("shared.conflictSides.destinationContent"),
        incoming: t("shared.conflictSides.stashedChanges"),
      };
    case "merge":
    case "squash":
      return {
        base: t("shared.conflictSides.mergeBase"),
        current: t("shared.conflictSides.currentHistory"),
        incoming:
          kind === "squash"
            ? t("shared.conflictSides.squashedSource")
            : t("shared.conflictSides.incomingHistory"),
      };
    default:
      return {
        base: t("shared.conflictSides.baseContent"),
        current: t("shared.conflictSides.currentContent"),
        incoming: t("shared.conflictSides.incomingContent"),
      };
  }
}
