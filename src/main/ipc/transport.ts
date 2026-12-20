import { errorText } from "@shared/error-codes";
import { AppError, GitError, err, type Result } from "@shared/errors";
import { t } from "@shared/i18n";
import {
  IPC_CHANNELS,
  IPC_EVENTS,
  type IpcChannel,
  type IpcEvent,
  type IpcEventArgs,
} from "@shared/ipc";
import { BrowserWindow, ipcMain } from "electron";

import { isRendererDocument } from "../application/renderer-url";

const applicationContents = new WeakSet<Electron.WebContents>();

export function registerApplicationContents(contents: Electron.WebContents): void {
  applicationContents.add(contents);
}

let activeRequests = 0;
let resetting = false;
let restart: "update" | "import" | undefined;
let onRequestsDrained: (() => void) | undefined;

function endRestart(): void {
  restart = undefined;
}

export function beginUpdateInstall(): () => void {
  if (resetting || restart || activeRequests > 1)
    throw new GitError({
      kind: "invalid-input",
      operation: t("operations.installUpdate"),
      message: errorText("main.transport.waitForOtherRequestsToFinishThenInstallTheUpdateAgain"),
    });

  restart = "update";

  return endRestart;
}

export async function beginReleaseDataImport(): Promise<() => void> {
  const busy = () =>
    new GitError({
      kind: "invalid-input",
      operation: t("operations.importReleaseData"),
      message: errorText("main.appData.busy"),
    });

  if (resetting || restart || onRequestsDrained) throw busy();

  // Closing the confirmation dialog can trigger refresh requests.
  if (activeRequests > 1) {
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => {
        onRequestsDrained = undefined;
        reject(busy());
      }, 5_000);

      onRequestsDrained = () => {
        clearTimeout(timeout);
        onRequestsDrained = undefined;
        restart = "import";
        resolve();
      };
    });
  } else {
    restart = "import";
  }

  return endRestart;
}

export async function exclusivelyReset(work: () => Promise<void>): Promise<void> {
  if (resetting || restart || activeRequests > 1)
    throw new GitError({
      kind: "invalid-input",
      operation: t("operations.resetAppData"),
      message: errorText("main.transport.waitForOtherRequestsToFinishThenResetEdaAgain"),
    });

  resetting = true;

  try {
    await work();
  } finally {
    resetting = false;
  }
}

type Handler = (event: Electron.IpcMainInvokeEvent, ...args: unknown[]) => Promise<Result<unknown>>;

export function handle(channel: IpcChannel, handler: Handler): void {
  ipcMain.handle(channel, async (event, ...args) => {
    const frame = event.senderFrame;

    if (
      !applicationContents.has(event.sender) ||
      !frame ||
      frame !== event.sender.mainFrame ||
      !isRendererDocument(frame.url)
    )
      return err({
        kind: "invalid-input",
        operation: channel,
        message: errorText("main.transport.untrustedFrame"),
      });

    const savingForRestart =
      channel === IPC_CHANNELS.sessionsChange || channel === IPC_CHANNELS.sessionsReadyToClose;

    if (resetting)
      return err({
        kind: "invalid-input",
        operation: channel,
        message: errorText("main.transport.edaIsResettingPleaseWait"),
      });

    if (restart && !savingForRestart)
      return err({
        kind: "invalid-input",
        operation: channel,
        message:
          restart === "import"
            ? errorText("main.appData.copying")
            : errorText("main.transport.edaIsRestartingToInstallAnUpdatePleaseWait"),
      });

    activeRequests++;

    try {
      return await handler(event, ...args);
    } catch (error) {
      if (error instanceof GitError) return err(error);
      console.error(`IPC handler ${channel} failed unexpectedly.`);

      if (error instanceof AppError)
        return err({
          kind: "unknown",
          operation: channel,
          code: error.code,
          message: error.text,
        });

      return err({
        kind: "unknown",
        operation: channel,
        message: errorText("main.transport.somethingWentWrongInsideEda"),
        suggestedAction: errorText("main.transport.ifThisKeepsHappeningPleaseReportItWithTheLog"),
      });
    } finally {
      activeRequests--;

      if (activeRequests === 1) onRequestsDrained?.();
    }
  });
}

export function broadcast<C extends IpcEvent>(channel: C, ...args: NoInfer<IpcEventArgs[C]>): void {
  for (const window of BrowserWindow.getAllWindows()) {
    window.webContents.send(channel, ...args);
  }
}

export async function withRepositoryChange<T>(
  repositoryId: string,
  work: () => Promise<T>,
): Promise<T> {
  try {
    return await work();
  } finally {
    broadcast(IPC_EVENTS.repositoryChanged, repositoryId);
  }
}
