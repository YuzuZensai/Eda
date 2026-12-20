import { spawn, type ChildProcess } from "node:child_process";
import { join } from "node:path";
import { StringDecoder } from "node:string_decoder";
import { resolveExecutable } from "./executable";
import type { ProcessRequest, ProcessResult, ProcessRunner } from "./process-runner";
import { ProcessSpawnError } from "./process-runner";

export class NodeProcessRunner implements ProcessRunner {
  async launch(
    executable: string,
    args: readonly string[],
    cwd: string,
    env: Record<string, string>,
  ): Promise<void> {
    const resolved = await this.resolve(executable, env);
    return new Promise((resolve, reject) => {
      const child = spawn(resolved, [...args], {
        cwd,
        env,
        shell: false,
        windowsHide: true,
        detached: true,
        stdio: "ignore",
      });

      child.once("error", (error) => reject(new ProcessSpawnError(executable, error)));
      child.once("spawn", () => {
        child.unref();
        resolve();
      });
    });
  }

  async run(request: ProcessRequest): Promise<ProcessResult> {
    if (request.signal?.aborted) return cancelledResult();

    const executable = await this.resolve(request.executable, request.env);

    if (request.signal?.aborted) return cancelledResult();
    return new Promise((resolve, reject) => {
      const child = spawn(executable, [...request.args], {
        shell: false,
        cwd: request.cwd,
        env: { ...request.env },
        detached: process.platform !== "win32",
        windowsHide: true,
      });

      const stdoutChunks: Buffer[] = [];
      const stderrChunks: Buffer[] = [];
      const maxStdoutBytes = request.maxStdoutBytes ?? 16 * 1024 * 1024;
      const maxStderrBytes = request.maxStderrBytes ?? 1024 * 1024;
      const progress = request.collapseStderrProgress ? progressCapture(maxStderrBytes) : undefined;

      let stdoutBytes = 0;
      let stderrBytes = 0;
      let outputLimitExceeded: "stdout" | "stderr" | undefined;
      let cancelled = false;
      let timedOut = false;
      let settled = false;
      const stdoutLines = request.onStdoutLine && lineReader(request.onStdoutLine);
      const stderrLines = request.onStderrLine && lineReader(request.onStderrLine);
      let stopKillTimer: (() => void) | undefined;

      const idleTimer =
        request.idleTimeoutMs === undefined
          ? undefined
          : setTimeout(() => {
              timedOut = true;
              stop();
            }, request.idleTimeoutMs);

      idleTimer?.unref();

      const closePipes = () => {
        child.stdout.destroy();
        child.stderr.destroy();
        child.stdin.destroy();
      };

      const stop = () => {
        clearTimeout(idleTimer);

        if (stopKillTimer) return;

        // A helper can inherit the pipes and keep "close" pending after Git exits.
        if (child.exitCode !== null || child.signalCode !== null) {
          closePipes();
          return;
        }

        stopKillTimer = killTree(child);
        if (process.platform === "win32") child.once("exit", closePipes);
      };

      const onAbort = () => {
        cancelled = true;
        stop();
      };

      if (request.signal) {
        if (request.signal.aborted) {
          onAbort();
        } else {
          request.signal.addEventListener("abort", onAbort, { once: true });
        }
      }

      const cleanup = () => {
        clearTimeout(idleTimer);
        request.signal?.removeEventListener("abort", onAbort);
        stopKillTimer?.();
      };

      const capture = (
        chunk: Buffer,
        chunks: Buffer[],
        currentBytes: number,
        limit: number,
        stream: "stdout" | "stderr",
      ): number => {
        const remaining = Math.max(0, limit - currentBytes);

        if (remaining > 0) chunks.push(chunk.subarray(0, remaining));

        const nextBytes = currentBytes + Math.min(chunk.length, remaining);

        if (chunk.length > remaining && outputLimitExceeded === undefined) {
          outputLimitExceeded = stream;
          stop();
        }

        return nextBytes;
      };

      child.stdout?.on("data", (chunk: Buffer) => {
        if (!stopKillTimer) idleTimer?.refresh();

        const previousBytes = stdoutBytes;
        stdoutBytes = capture(chunk, stdoutChunks, stdoutBytes, maxStdoutBytes, "stdout");
        stdoutLines?.write(chunk.subarray(0, stdoutBytes - previousBytes));
      });

      child.stderr?.on("data", (chunk: Buffer) => {
        if (!stopKillTimer) idleTimer?.refresh();

        if (progress) {
          if (outputLimitExceeded) return;

          const consumed = progress.write(chunk);
          stderrLines?.write(chunk.subarray(0, consumed));

          if (consumed < chunk.length) {
            outputLimitExceeded = "stderr";
            stop();
          }

          return;
        }

        const previousBytes = stderrBytes;
        stderrBytes = capture(chunk, stderrChunks, stderrBytes, maxStderrBytes, "stderr");

        stderrLines?.write(chunk.subarray(0, stderrBytes - previousBytes));
      });

      child.on("error", (error: NodeJS.ErrnoException) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(new ProcessSpawnError(request.executable, error));
      });

      let inputError: Error | undefined;
      child.stdin.on("error", (error: Error) => {
        inputError = error;
      });

      child.on("close", (code) => {
        if (settled) return;

        settled = true;
        cleanup();

        stdoutLines?.end();
        stderrLines?.end();

        if (inputError && code === 0 && !cancelled && !timedOut && !outputLimitExceeded) {
          reject(inputError);
          return;
        }
        resolve({
          exitCode: code ?? (cancelled ? 130 : 1),
          stdout: Buffer.concat(stdoutChunks),
          stderr: progress?.result() ?? Buffer.concat(stderrChunks),
          cancelled,
          ...(timedOut && { timedOut }),
          ...(outputLimitExceeded !== undefined && { outputLimitExceeded }),
        });
      });

      if (request.stdin !== undefined) {
        child.stdin?.end(request.stdin);
      } else {
        child.stdin?.end();
      }
    });
  }

  private async resolve(
    executable: string,
    env: Readonly<Record<string, string>>,
  ): Promise<string> {
    try {
      return await resolveExecutable(executable, env);
    } catch (error) {
      throw new ProcessSpawnError(executable, error as NodeJS.ErrnoException);
    }
  }
}

// A bare carriage return overwrites Git's current progress line.
function progressCapture(limit: number) {
  const bytes = Buffer.alloc(limit);
  let length = 0;
  let lineStart = 0;

  return {
    write(chunk: Buffer) {
      for (let index = 0; index < chunk.length; index++) {
        const byte = chunk[index]!;

        if (bytes[length - 1] === 13 && byte !== 10) length = lineStart;
        if (length === limit) return index;

        bytes[length++] = byte;
        if (byte === 10) lineStart = length;
      }

      return chunk.length;
    },

    result: () => bytes.subarray(0, length),
  };
}

function lineReader(emit: (line: string) => void) {
  const decoder = new StringDecoder("utf8");
  let pending = "";
  return {
    write(chunk: Buffer) {
      const lines = decoder.write(chunk).split(/\r\n|\r|\n/);
      lines[0] = pending + lines[0];
      pending = lines.pop() ?? "";
      for (const line of lines) if (line) emit(line);
    },
    end() {
      pending += decoder.end();
      if (pending) emit(pending);
    },
  };
}

function cancelledResult(): ProcessResult {
  return {
    exitCode: 130,
    stdout: Buffer.alloc(0),
    stderr: Buffer.alloc(0),
    cancelled: true,
  };
}

function killTree(child: ChildProcess): () => void {
  const pid = child.pid;
  if (pid === undefined) return () => {};

  let timer: ReturnType<typeof setTimeout> | undefined;

  const fallback = () => {
    if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
  };

  try {
    if (process.platform === "win32") {
      spawn(
        join(process.env["SystemRoot"] ?? "C:\\Windows", "System32", "taskkill.exe"),
        ["/pid", String(pid), "/T", "/F"],
        {
          shell: false,
          windowsHide: true,
          stdio: "ignore",
          timeout: 5000,
        },
      )
        .once("error", fallback)
        .once("exit", (code) => {
          if (code !== 0) fallback();
        });
    } else {
      process.kill(-pid, "SIGTERM");
      timer = setTimeout(() => {
        try {
          process.kill(-pid, "SIGKILL");
        } catch {
          fallback();
        }
      }, 1500);
      timer.unref();
    }
  } catch {
    fallback();
  }

  return () => {
    if (timer) clearTimeout(timer);
  };
}
