import type * as ChildProcessModule from "node:child_process";
import { ChildProcess, spawn } from "node:child_process";
import { PassThrough } from "node:stream";
import { NodeProcessRunner } from "@main/git/execution/node-process-runner";

vi.mock("node:child_process", async (importOriginal) => {
  const original = await importOriginal<typeof ChildProcessModule>();
  return { ...original, spawn: vi.fn() };
});

it("keeps an active transfer alive when either stream produces partial progress", async () => {
  const child = new ChildProcess();
  child.stdin = new PassThrough();
  child.stdout = new PassThrough();
  child.stderr = new PassThrough();

  vi.mocked(spawn).mockImplementationOnce(() => {
    queueMicrotask(() => {
      vi.advanceTimersByTime(900);
      child.stdout!.emit("data", Buffer.from("partial"));
      vi.advanceTimersByTime(900);
      child.stderr!.emit("data", Buffer.from("progress"));
      vi.advanceTimersByTime(900);
      child.emit("close", 0);
    });

    return child;
  });

  vi.useFakeTimers();

  try {
    const result = await new NodeProcessRunner().run({
      executable: process.execPath,
      args: [],
      env: {},
      idleTimeoutMs: 1000,
    });

    expect(result.timedOut).toBeFalsy();
    expect(result.exitCode).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    vi.useRealTimers();
  }
});

it.each([true, false])(
  "preserves UTF-8 split across stderr chunks (newline: %s)",
  async (newline) => {
    const child = new ChildProcess();
    child.stdin = new PassThrough();
    child.stdout = new PassThrough();
    child.stderr = new PassThrough();
    const message = "remote: café 日本語";
    const bytes = Buffer.from(message + (newline ? "\n" : ""));
    const lines: string[] = [];
    const progress: string[] = [];

    vi.mocked(spawn).mockImplementationOnce(() => {
      queueMicrotask(() => {
        for (const byte of Buffer.from("receiving 50%\rcafé 100%"))
          child.stdout!.emit("data", Buffer.from([byte]));
        for (const byte of bytes) child.stderr!.emit("data", Buffer.from([byte]));
        child.emit("close", 0);
      });
      return child;
    });

    const result = await new NodeProcessRunner().run({
      executable: process.execPath,
      args: [],
      env: {},
      onStdoutLine: (line) => progress.push(line),
      onStderrLine: (line) => lines.push(line),
    });

    expect(lines).toEqual([message]);
    expect(progress).toEqual(["receiving 50%", "café 100%"]);
    expect(result.stderr).toEqual(bytes);
  },
);
