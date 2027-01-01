import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { ok } from "@shared/errors";
import { conflictSides } from "@shared/workflows/conflict-sides";
import { GIT_FILE_MODE } from "@shared/repository/git-file-mode";
import type { ResolveConflictRequest } from "@shared/workflows/workflow";
import { ConflictResultView } from "@renderer/features/changes/ConflictResultView";
import { ConflictEditor } from "@renderer/features/changes/ConflictEditor";
import { applyConflictEdit } from "@renderer/features/changes/conflict-text";
import { useRepositoryStore } from "@renderer/stores/repository-store";

it("navigates conflicts, keeps surrounding text and diff3 bases out of the chosen lines, and advances after staging", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const state = useRepositoryStore.getState();
  const changes = ["docs/one.txt", "two.txt"].map((path) => ({
    path,
    kind: "unmerged" as const,
    index: "U" as const,
    worktree: "U" as const,
    submodule: "N...",
  }));
  const output = [
    "pre",
    "<<<<<<< HEAD",
    "one",
    "one more",
    "||||||| base",
    "ancestor",
    "=======",
    "other one",
    ">>>>>>> topic",
    "between",
    "<<<<<<< HEAD",
    "=======",
    "other two",
    ">>>>>>> topic",
    "end",
    "",
  ].join("\r\n");
  let workingText = output;
  const inspect = vi.fn(async (_repository: string, path: string) =>
    ok({
      path,
      token: path,
      markerSize: 7,
      hasMarkers: workingText.includes("<<<<<<<"),
      workflow: null,
      base: null,
      current: null,
      incoming: null,
      output: workingText,
      outputKind: "file",
      newline: "crlf",
    }),
  );
  const selectChange = vi.fn().mockResolvedValue(undefined);
  const resolve = vi.fn(async (request: ResolveConflictRequest) => {
    if (request.text !== undefined) workingText = request.text;
    return ok(undefined);
  });
  vi.stubGlobal("eda", { conflicts: { inspect, resolve } });
  useRepositoryStore.setState({
    repositoryId: "repo",
    status: { branch: { ahead: 0, behind: 0, unborn: false, detached: false }, changes },
    identityId: "profile",
    selectChange,
    syncFromDisk: vi.fn().mockResolvedValue(undefined),
  });
  const element = document.createElement("div");
  document.body.append(element);
  const root = createRoot(element);
  const chunk = (number: number) =>
    element.querySelector<HTMLElement>(`[role="group"][aria-label="Conflict ${number}"]`)!;
  const button = (name: string, within: ParentNode = element) =>
    [...within.querySelectorAll("button")].find(
      (control) => (control.getAttribute("aria-label") ?? control.textContent) === name,
    )!;
  const outputText = () => document.querySelector("textarea")?.value.replaceAll("\r\n", "\n");
  try {
    await act(async () =>
      root.render(<ConflictEditor repositoryId="repo" path="docs/one.txt" onBack={vi.fn()} />),
    );
    const heading = element.querySelector("h2");
    expect(heading?.textContent).toBe("one.txt");
    expect(heading?.getAttribute("aria-label")).toBe("docs/one.txt");
    expect(document.activeElement).toBe(heading);
    expect(button("Save and mark resolved").disabled).toBe(true);
    expect(outputText()).toBe("pre\nancestor\nbetween\nend\n");
    await act(async () => button("Edit conflict markers").click());
    expect(outputText()).toBe(output.replaceAll("\r\n", "\n"));
    await act(async () => button("Show merged preview").click());
    expect(chunk(1).textContent).toContain("Unresolved");
    expect(chunk(2).textContent).toContain("Unresolved");
    const comparison = element.querySelector('[aria-label="File comparison"]')!;
    expect(comparison.textContent).toContain("between");
    expect(comparison.textContent).not.toContain("ancestor");
    expect(
      comparison
        .querySelector('[aria-label="Incoming content, line 4"]')
        ?.getAttribute("aria-description"),
    ).toBe("other two");

    expect(comparison.textContent).toContain("No lines on this side");
    await act(async () => button("Use current content", chunk(2)).click());
    expect(chunk(2).textContent).toContain("Resolved");
    expect(outputText()).toBe("pre\nancestor\nbetween\nend\n");
    await act(async () => button("Undo last choice").click());
    await act(async () => button("Previous").click());
    await act(async () => button("Next").click());
    expect(chunk(2).getAttribute("aria-current")).toBe("true");
    await act(async () => button("Use incoming content", chunk(2)).click());
    expect(outputText()).toBe("pre\nancestor\nbetween\nother two\nend\n");
    expect(chunk(1).getAttribute("aria-current")).toBe("true");
    await act(async () => button("Reopen", chunk(2)).click());
    expect(outputText()).toBe("pre\nancestor\nbetween\nend\n");
    await act(async () => button("Undo last choice").click());
    expect(outputText()).toBe("pre\nancestor\nbetween\nother two\nend\n");
    await act(async () => root.render(null));
    useRepositoryStore.setState({ identityId: "another profile" });
    await act(async () =>
      root.render(<ConflictEditor repositoryId="repo" path="docs/one.txt" onBack={vi.fn()} />),
    );
    expect(outputText()).toBe("pre\nancestor\nbetween\nend\n");

    await act(async () => root.render(null));
    useRepositoryStore.setState({ identityId: "profile" });
    await act(async () =>
      root.render(<ConflictEditor repositoryId="repo" path="docs/one.txt" onBack={vi.fn()} />),
    );
    expect(outputText()).toBe("pre\nancestor\nbetween\nother two\nend\n");
    expect(button("Save output").disabled).toBe(true);
    expect(element.textContent).toContain("This preview hides unresolved conflicts");
    await act(async () => button("Edit conflict markers").click());
    const partial = outputText();
    expect(partial).toContain("<<<<<<< HEAD");
    await act(async () => button("Save output").click());
    expect(workingText.replaceAll("\r\n", "\n")).toBe(partial);
    expect(workingText).toBe(
      output.slice(0, output.lastIndexOf("<<<<<<< HEAD")) + "other two\r\nend\r\n",
    );
    expect(button("Save and mark resolved").disabled).toBe(true);
    await act(async () => button("Use both in order").click());
    await act(async () => button("Save and mark resolved").click());
    expect(resolve).toHaveBeenCalledWith({
      repositoryId: "repo",
      token: "docs/one.txt",
      choice: "text",
      text: "pre\r\none\r\none more\r\nother one\r\nbetween\r\nother two\r\nend\r\n",
      stage: true,
    });
    expect(selectChange).toHaveBeenCalledWith(changes[1], "conflicted");
  } finally {
    await act(async () => root.unmount());
    element.remove();
    useRepositoryStore.setState(state, true);
    vi.unstubAllGlobals();
  }
});

it("keeps mixed line endings around manual edits to the LF-normalized textarea", () => {
  const original = "before\r\nfirst\nsecond\r\nafter\n";
  const edited = applyConflictEdit(original, "before\nreplacement\nafter\n");
  expect(edited).toBe("before\r\nreplacement\r\nafter\n");
  expect(applyConflictEdit(edited, "replacement\nafter\n")).toBe("replacement\r\nafter\n");
});

it("distinguishes an absent side from an empty file, a symlink target, and a submodule commit", () => {
  const oid = "a".repeat(40);
  const cases = [
    { current: null, result: "Record the deletion of file.txt." },
    { current: { mode: GIT_FILE_MODE.regular, text: "" }, result: "This file is empty." },
    {
      current: { mode: GIT_FILE_MODE.symlink, text: "../actual" },
      result: "Symbolic link target",
    },
    { current: { mode: GIT_FILE_MODE.submodule, text: null }, result: `Submodule commit ${oid}` },
  ];

  for (const { current, result } of cases) {
    const element = document.createElement("div");
    element.innerHTML = renderToStaticMarkup(
      <ConflictResultView
        preview={{
          path: "file.txt",
          base: null,
          current: current && { ...current, oid, bytes: current.text?.length ?? 0 },
          incoming: null,
          output: null,
          outputKind: "missing",
        }}
        sides={conflictSides("merge")}
        choice="current"
        onChoose={vi.fn()}
      >
        {null}
      </ConflictResultView>,
    );
    const panel = element.querySelector('[role="tabpanel"]');
    expect(panel?.textContent).toContain(result);
    if (current?.mode === GIT_FILE_MODE.symlink) expect(panel?.textContent).toContain(current.text);
    const tabs = element.querySelector('[role="tablist"]')?.textContent;
    expect(tabs).not.toContain("Merge editor");
    if (!current) expect(tabs).toContain("Accept deletion from current history");
    if (current?.mode === GIT_FILE_MODE.submodule) expect(tabs).not.toContain("Working file");
  }
});
