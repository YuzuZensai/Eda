import { it, expect } from "vitest";
import { parsePrunePreview } from "@main/git/operations/lfs-prune";

it("distinguishes a completed cleanup with no eligible objects from an unusable preview", () => {
  expect(parsePrunePreview("2 local objects, 2 retained, done.\n")).toEqual({
    objects: [],
    size: "",
  });

  expect(parsePrunePreview("")).toBeNull();
  expect(parsePrunePreview("2 local objects, 1 retained, done.")).toBeNull();
});

it("rejects truncated cleanup output and repeated object IDs that hide a missing candidate", () => {
  const line = " * " + "a".repeat(64) + " (7 B)";

  expect(parsePrunePreview("1 file would be pruned (7 B)\r\n" + line)).toBeNull();

  expect(
    parsePrunePreview("2 files would be pruned (14 B)\r\n" + line + "\r\n" + line + ", done."),
  ).toBeNull();

  expect(
    parsePrunePreview("1 file would be pruned (7 B)\r\n" + line + "\r\n" + line + ", done."),
  ).toEqual({ objects: ["a".repeat(64)], size: "7 B" });
});
