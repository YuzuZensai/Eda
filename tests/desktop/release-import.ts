import assert from "node:assert/strict";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ElectronApplication } from "playwright";
import { DEVELOPMENT_RESTART } from "../../src/shared/application.ts";
import { isRecord } from "../../src/shared/validation.ts";
import { electron } from "../helpers/fixture-electron.ts";
import { fixtureEnvironment } from "../helpers/fixture-environment.ts";

const root = await mkdtemp(join(tmpdir(), "eda-import-"));
const release = join(root, "Eda");
const development = join(root, "Eda-Dev");

let running: ElectronApplication | undefined;

async function launch(path: string, args: string[] = []) {
  await mkdir(path, { recursive: true });

  const env = fixtureEnvironment(root);
  if (path === development) env["VITE_DEV_SERVER_URL"] = "fixture";

  const app = await electron.launch({
    args: ["dist/main/index.js", "--no-sandbox", `--user-data-dir=${path}`, ...args],
    env,
  });
  running = app;

  const page = await app.firstWindow();
  await page.getByRole("button", { name: "Get started", exact: true }).waitFor();

  return { app, page };
}

try {
  const source = await launch(release);

  const setting = await source.page.evaluate(() =>
    window.eda.settings.set(
      "background",
      { kind: "application" },
      { image: "", strength: 85, blur: 2 },
    ),
  );

  assert.ok(setting.ok);

  if (process.platform === "win32") {
    const fixture = await source.app.evaluate(async ({ safeStorage }) =>
      (await safeStorage.encryptStringAsync("fixture")).toString("base64"),
    );

    await writeFile(join(release, "secrets.vault"), JSON.stringify({ fixture }));
  }

  await source.app.close();
  running = undefined;

  const target = await launch(development);

  await target.app.evaluate(({ app, dialog }, root) => {
    app.setPath("appData", root);

    dialog.showOpenDialog = async () => {
      await new Promise((resolve) => setTimeout(resolve, 250));

      return { canceled: true, filePaths: [] };
    };

    dialog.showMessageBox = async () => ({ response: 1, checkboxChecked: false });

    let refuseRestart = true;
    app.relaunch = (options) => {
      if (!options?.args?.includes("--eda-import-release-data"))
        throw new Error("Missing import argument");

      if (refuseRestart) {
        refuseRestart = false;
        throw new Error("Fixture restart failed");
      }

      const quit = app.quit;
      app.quit = () => {
        app.quit = quit;
      };
    };
  }, root);

  const rejected = await target.page.evaluate(() => window.eda.app.debug("import-release-data"));

  assert.equal(rejected.ok, false);
  assert.ok(!(await readdir(development)).includes(".release-import-pending"));

  const result = await target.page.evaluate(async () => {
    const other = window.eda.app.chooseMergeTool();
    const copy = window.eda.app.debug("import-release-data");

    await other;

    return copy;
  });

  if (!result.ok) throw new Error(result.error.message);

  await target.app.close();
  running = undefined;

  const imported = await launch(development, [DEVELOPMENT_RESTART.argument]);

  const copied = await imported.page.evaluate(() => window.eda.settings.resolve("background", {}));

  assert.ok(copied.ok);
  assert.equal(copied.value.value.strength, 85);

  if (process.platform === "win32") {
    const vault: unknown = JSON.parse(await readFile(join(development, "secrets.vault"), "utf8"));

    assert.ok(isRecord(vault) && typeof vault["fixture"] === "string");

    const value = await imported.app.evaluate(
      async ({ safeStorage }, encoded: string) =>
        (await safeStorage.decryptStringAsync(Buffer.from(encoded, "base64"))).result,
      vault["fixture"],
    );

    assert.equal(value, "fixture");
  }
} finally {
  await running?.close();

  await rm(root, { recursive: true, force: true, maxRetries: 10 });
}
