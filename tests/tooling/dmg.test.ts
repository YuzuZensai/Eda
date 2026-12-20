import assert from "node:assert/strict";
import { test } from "node:test";
import { createDiskImage } from "../../scripts/package.ts";

const busy = new Error("Command failed: hdiutil create\nhdiutil: create failed - Resource busy\n");
const skipDelay = async () => {};

test("DMG creation recovers from temporary resource contention", async () => {
  let attempts = 0;
  await createDiskImage(
    "stage",
    "Eda.dmg",
    () => {
      if (++attempts === 1) throw busy;
    },
    skipDelay,
  );
  assert.equal(attempts, 2);
});

test("DMG creation stops retrying persistent contention and fails immediately for other errors", async () => {
  for (const error of [busy, new Error("hdiutil: create failed - Permission denied")]) {
    let attempts = 0;
    await assert.rejects(
      createDiskImage(
        "stage",
        "Eda.dmg",
        () => {
          attempts++;
          throw error;
        },
        skipDelay,
      ),
      error,
    );
    assert.equal(attempts, error === busy ? 4 : 1);
  }
});
