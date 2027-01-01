import { act } from "react";
import { onTestFinished } from "vitest";
import type { RepositoryChange } from "@shared/repository/repository-read";
import { emptySession, emptyView } from "@shared/identity/profile-session";
import { defaultFileView, MAX_FILE_VIEW_PATHS } from "@shared/preferences/file-view";
import { createRoot } from "react-dom/client";
import { ChangesPanel } from "@renderer/features/changes/ChangesPanel";
import { useRepositoryStore } from "@renderer/stores/repository-store";
import { useSessionStore } from "@renderer/stores/session-store";

it("copies and stages the right-clicked file, confirms discard, and dismisses menus on repository switches", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

  const previewDiscard = vi.fn(async () => ({
    ok: true,
    value: {
      token: "review",
      paths: ["file.txt"],
      tracked: 1,
      deletedPaths: [],
      untracked: 0,
      bytes: 20,
    },
  }));

  const applyDiscard = vi.fn();
  const copyText = vi.fn(async () => ({ ok: true, value: undefined }));

  vi.stubGlobal("eda", { app: { copyText }, repository: { previewDiscard, applyDiscard } });

  const previous = useRepositoryStore.getState();
  const session = useSessionStore.getState();
  const stage = vi.fn();
  const unstage = vi.fn();
  const stash = vi.fn();
  const container = document.createElement("div");

  document.body.append(container);

  const root = createRoot(container);
  const open = async () => {
    const file = container.querySelector('button[aria-label="Unstaged file.txt, status M"]')!;

    expect(file).toBeTruthy();

    await act(async () =>
      file.dispatchEvent(
        new MouseEvent("contextmenu", { bubbles: true, clientX: 20, clientY: 20 }),
      ),
    );
  };

  const action = (label: string) =>
    Array.from(document.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')).find((item) =>
      item.textContent?.includes(label),
    )!;

  try {
    useSessionStore.setState({ snapshot: null });
    useRepositoryStore.setState({
      repositoryId: "repo",
      identityId: "profile",
      writing: false,
      stage,
      unstage,
      stash,
      status: {
        branch: { ahead: 0, behind: 0, detached: false, unborn: false },
        changes: [
          { path: "file.txt", kind: "ordinary", index: ".", worktree: "M", submodule: "N..." },
        ],
      },
    });
    await act(async () => root.render(<ChangesPanel />));
    await open();
    expect(
      [...document.querySelectorAll('[role="menuitem"]')].filter(
        (item) => item.textContent === "Working file",
      ),
    ).toHaveLength(1);
    expect(action("File path")).toBeUndefined();
    await act(async () => action("Copy").click());
    await act(async () => action("File path").click());
    expect(copyText).toHaveBeenCalledExactlyOnceWith("file.txt");
    expect(document.querySelector('[role="menu"]')).toBeNull();

    await open();
    await act(async () => action("Stage").click());
    expect(stage).toHaveBeenCalledWith(["file.txt"]);

    await open();
    await act(async () => action("Stash file").click());
    expect(stash).toHaveBeenCalledWith(["file.txt"]);
    expect(document.querySelector('[role="dialog"]')).toBeNull();

    await open();
    await act(async () => action("Discard").click());
    expect(previewDiscard).toHaveBeenCalledWith("repo", ["file.txt"]);
    expect(applyDiscard).not.toHaveBeenCalled();

    const confirm = Array.from(document.querySelectorAll<HTMLButtonElement>("button")).find(
      (item) => item.textContent === "Discard changes to 1 file",
    )!;

    expect(confirm.disabled).toBe(true);

    const close = Array.from(document.querySelectorAll<HTMLButtonElement>("button")).find(
      (item) => item.textContent === "Cancel",
    )!;

    await act(async () => close.click());
    await open();
    await act(async () => action("Copy").click());
    await act(async () => useRepositoryStore.setState({ repositoryId: "other" }));
    expect(document.querySelector('[role="menu"]')).toBeNull();

    await act(async () => useRepositoryStore.setState({ repositoryId: "repo" }));
    expect(document.querySelector('[role="menu"]')).toBeNull();
    expect(applyDiscard).not.toHaveBeenCalled();

    await act(async () =>
      useRepositoryStore.setState({
        status: {
          branch: { ahead: 0, behind: 0, detached: false, unborn: false },
          changes: [
            { path: "file.txt", kind: "ordinary", index: "M", worktree: ".", submodule: "N..." },
          ],
        },
      }),
    );

    const stagedFile = container.querySelector('button[aria-label="Staged file.txt, status M"]')!;

    await act(async () =>
      stagedFile.dispatchEvent(
        new KeyboardEvent("keydown", { key: "F10", shiftKey: true, bubbles: true }),
      ),
    );
    expect(action("Discard")).toBeUndefined();
    expect(action("Stash file").disabled).toBe(false);

    await act(async () => action("Unstage").click());
    expect(unstage).toHaveBeenCalledWith(["file.txt"]);
  } finally {
    await act(async () => root.unmount());
    container.remove();
    useRepositoryStore.setState(previous);
    useSessionStore.setState(session);
    vi.unstubAllGlobals();
  }
});

async function renderSelectionPanel(changes: RepositoryChange[]) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("eda", { sessions: { change: vi.fn(async () => ({ ok: true })) } });

  const previous = useRepositoryStore.getState();
  const session = useSessionStore.getState();

  const stage = vi.fn();
  const unstage = vi.fn();
  const selectChange = vi.fn();

  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);

  const panel = () => container.querySelector("section")!;

  const click = async (label: string, modifiers: MouseEventInit = {}) => {
    const target = container.querySelector<HTMLElement>(`[aria-label="${label}"]`)!;

    await act(async () =>
      target.dispatchEvent(new MouseEvent("click", { bubbles: true, ...modifiers })),
    );
  };

  const press = async (
    key: string,
    modifiers: KeyboardEventInit = {},
    target: Element = panel(),
  ) => {
    await act(async () =>
      target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, ...modifiers })),
    );
  };

  const checked = () =>
    Array.from(container.querySelectorAll("input:checked"), (input) =>
      input.getAttribute("aria-label")?.replace("Select ", ""),
    );

  onTestFinished(async () => {
    await act(async () => root.unmount());
    await useSessionStore.getState().flush();
    container.remove();

    useRepositoryStore.setState(previous);
    useSessionStore.setState(session);
    vi.unstubAllGlobals();
  });

  useSessionStore.setState({
    snapshot: {
      context: { profileId: "profile", windowId: "primary", generation: 1 },
      session: {
        ...emptySession(),
        views: { repo: { ...emptyView(), grouped: true, files: defaultFileView(true) } },
      },
      drafts: {},
      recovery: null,
    },
  });

  useRepositoryStore.setState({
    repositoryId: "repo",
    identityId: "profile",
    writing: false,
    selection: null,
    stage,
    unstage,
    selectChange,
    status: {
      branch: { ahead: 0, behind: 0, detached: false, unborn: false },
      changes,
    },
  });

  await act(async () => root.render(<ChangesPanel />));

  return { click, press, checked, stage, unstage, selectChange, container };
}

const mixedChanges: RepositoryChange[] = [
  { path: "z", kind: "ordinary", index: ".", worktree: "M", submodule: "N..." },
  { path: "src/b", kind: "ordinary", index: ".", worktree: "M", submodule: "N..." },
  { path: "src/a", kind: "ordinary", index: "M", worktree: "M", submodule: "N..." },
  { path: "src/c", kind: "untracked", index: "?", worktree: "?", submodule: "N..." },
  { path: "conflict", kind: "unmerged", index: "U", worktree: "U", submodule: "N..." },
];

it("extends, trims and toggles visible working files independently of their staged copies", async () => {
  const { click, press, checked, stage, unstage, selectChange } =
    await renderSelectionPanel(mixedChanges);

  await click("Unstaged z, status M");
  await click("Unstaged src/b, status M", { shiftKey: true });

  expect(checked()).toEqual(["unstaged src/b", "untracked src/c", "unstaged z"]);

  await press("ArrowDown", { shiftKey: true });
  expect(checked()).toEqual(["untracked src/c", "unstaged z"]);

  await press("ArrowUp", { shiftKey: true });
  expect(checked()).toEqual(["unstaged src/b", "untracked src/c", "unstaged z"]);
  expect(selectChange).toHaveBeenCalledTimes(1);

  await click("Untracked src/c, status ?", { ctrlKey: true });
  expect(checked()).toEqual(["unstaged src/b", "unstaged z"]);

  await press("s");
  expect(stage).toHaveBeenCalledExactlyOnceWith(["src/b", "z"]);

  await click("Staged src/a, status M", { metaKey: true });
  expect(checked()).toEqual(["staged src/a", "unstaged src/b", "unstaged z"]);

  await press("s");
  expect(unstage).toHaveBeenCalledExactlyOnceWith(["src/a"]);

  await click("Unstaged src/a, status M");
  expect(checked()).toEqual(["unstaged src/a"]);
  expect(selectChange).toHaveBeenLastCalledWith(
    expect.objectContaining({ path: "src/a" }),
    "unstaged",
  );
});

it("shares the range anchor with checkboxes and excludes collapsed files and conflicts from select all", async () => {
  const { click, press, checked, stage, container } = await renderSelectionPanel(mixedChanges);

  await click("Unstaged src/a, status M");
  await click("Select untracked src/c", { shiftKey: true });

  expect(checked()).toEqual(["unstaged src/a", "unstaged src/b", "untracked src/c"]);

  await press("Escape");
  expect(checked()).toEqual([]);

  await click("Select unstaged src/b");
  await click("Select unstaged z", { shiftKey: true });

  expect(checked()).toEqual(["unstaged src/b", "untracked src/c", "unstaged z"]);

  await press(
    "a",
    { ctrlKey: true },
    container.querySelector('input[aria-label="Filter changed files"]')!,
  );

  expect(checked()).toEqual(["unstaged src/b", "untracked src/c", "unstaged z"]);

  await press("a", { metaKey: true });
  expect(checked()).toEqual([
    "staged src/a",
    "unstaged src/a",
    "unstaged src/b",
    "untracked src/c",
    "unstaged z",
  ]);

  const folders = container.querySelectorAll<HTMLButtonElement>('[aria-label="Collapse src"]');

  await act(async () => folders[1]!.click());
  expect(checked()).toEqual(["staged src/a", "unstaged z"]);

  await press("a", { ctrlKey: true });
  await click("Stage 1 selected files");

  expect(stage).toHaveBeenLastCalledWith(["z"]);

  await click("Expand src");
  expect(checked()).toEqual(["staged src/a", "unstaged z"]);
});

it("skips conflicts on Shift+Home and adds a separate range with Ctrl+Shift", async () => {
  const { click, press, checked } = await renderSelectionPanel(mixedChanges);

  await click("Unstaged src/a, status M");
  await press("Home", { shiftKey: true });

  expect(checked()).toEqual(["staged src/a", "unstaged src/a"]);

  await click("Unstaged z, status M", { ctrlKey: true });
  await click("Select untracked src/c", { ctrlKey: true, shiftKey: true });

  expect(checked()).toEqual(["staged src/a", "unstaged src/a", "untracked src/c", "unstaged z"]);
});

it("keeps the previous selection and reports an oversized range instead of silently truncating it", async () => {
  const { press, checked, stage } = await renderSelectionPanel(
    Array.from({ length: MAX_FILE_VIEW_PATHS + 1 }, (_, i) => ({
      path: `file-${i}`,
      kind: "ordinary",
      index: ".",
      worktree: "M",
      submodule: "N...",
    })),
  );

  await press("Home");
  await press("a", { ctrlKey: true });

  expect(document.body.textContent).toContain("Filter the list to narrow your selection.");
  expect(checked()).toEqual(["unstaged file-0"]);
  expect(stage).not.toHaveBeenCalled();
});

it("selects through offscreen rows and only stages the files that match the filter", async () => {
  const paths = Array.from({ length: 110 }, (_, index) => `item-${String(index).padStart(3, "0")}`);
  const { press, stage, checked } = await renderSelectionPanel(
    paths.map((path) => ({ path, kind: "ordinary", index: ".", worktree: "M", submodule: "N..." })),
  );

  await press("Home");
  await press("End", { shiftKey: true });

  expect(checked().length).toBeLessThan(paths.length);

  await press("s");
  expect(stage).toHaveBeenCalledExactlyOnceWith(paths);

  await act(async () => {
    const { snapshot, setView } = useSessionStore.getState();

    setView("repo", { files: { ...snapshot!.session.views["repo"]!.files!, query: "item-10" } });
  });

  await press("a", { ctrlKey: true });
  await press("s");

  expect(stage).toHaveBeenLastCalledWith(paths.slice(100));
});

it.each(["path", "tree"] as const)(
  "combines tracked and untracked files under Unstaged in %s view while preserving file actions",
  async (mode) => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

    const previewDiscard = vi.fn(async () => ({
      ok: true,
      value: {
        token: "review",
        paths: ["src/modified.txt", "src/new.txt"],
        tracked: 1,
        deletedPaths: ["src/new.txt"],
        untracked: 1,
        bytes: 20,
      },
    }));

    vi.stubGlobal("eda", {
      sessions: { change: vi.fn(async () => ({ ok: true, value: undefined })) },
      repository: { previewDiscard },
    });

    const previous = useRepositoryStore.getState();
    const session = useSessionStore.getState();
    const stage = vi.fn();
    const unstage = vi.fn();
    const selectChange = vi.fn();
    const container = document.createElement("div");

    document.body.append(container);

    const root = createRoot(container);
    const button = (label: string) => {
      const found = Array.from(container.querySelectorAll<HTMLButtonElement>("button")).find(
        (item) => item.getAttribute("aria-label") === label || item.textContent === label,
      );

      expect(found, label).toBeTruthy();
      return found!;
    };

    try {
      useSessionStore.setState({
        snapshot: {
          context: { profileId: "profile", windowId: "primary", generation: 1 },
          session: {
            ...emptySession(),
            views: {
              repo: {
                ...emptyView(),
                grouped: mode === "tree",
                files: { ...defaultFileView(), mode, selected: ["untracked:src/new.txt"] },
              },
            },
          },
          drafts: {},
          recovery: null,
        },
      });
      useRepositoryStore.setState({
        repositoryId: "repo",
        identityId: "profile",
        writing: false,
        selection: null,
        selectChange,
        stage,
        unstage,
        status: {
          branch: { ahead: 0, behind: 0, detached: false, unborn: false },
          changes: [
            {
              path: "src/modified.txt",
              kind: "ordinary",
              index: "M",
              worktree: "M",
              submodule: "N...",
            },
            {
              path: "src/new.txt",
              kind: "untracked",
              index: "?",
              worktree: "?",
              submodule: "N...",
            },
            {
              path: "conflict.txt",
              kind: "unmerged",
              index: "U",
              worktree: "U",
              submodule: "N...",
            },
          ],
        },
      });
      await act(async () => root.render(<ChangesPanel />));

      const headings = Array.from(container.querySelectorAll("span")).filter((item) =>
        ["Conflicts", "Staged", "Unstaged", "Untracked"].includes(item.textContent ?? ""),
      );

      expect(headings.map((item) => item.textContent)).toEqual(["Conflicts", "Staged", "Unstaged"]);
      expect(headings[2]?.parentElement?.textContent).toBe("Unstaged2Stage all");
      expect(container.querySelector('[aria-label="2 unstaged files"]')).toBeTruthy();
      expect(
        Array.from(container.querySelectorAll("button")).filter(
          (item) => item.textContent === "Stage all",
        ),
      ).toHaveLength(1);

      expect(
        button("Untracked src/new.txt, status ?").querySelector(".text-git-added svg"),
      ).toBeTruthy();

      await act(async () => button("Stage all").click());
      expect(stage).toHaveBeenLastCalledWith(["src/modified.txt", "src/new.txt"]);
      await act(async () => button("Unstage all").click());
      expect(unstage).toHaveBeenLastCalledWith(["src/modified.txt"]);

      if (mode === "tree") {
        await act(async () => button("Stage everything in src").click());
        expect(stage).toHaveBeenLastCalledWith(["src/modified.txt", "src/new.txt"]);
        await act(async () =>
          Array.from(container.querySelectorAll<HTMLButtonElement>('[aria-label="Collapse src"]'))
            .at(-1)!
            .click(),
        );
        expect(
          container.querySelector('[aria-label="Untracked src/new.txt, status ?"]'),
        ).toBeNull();
        expect(
          container.querySelector('[aria-label="Unstaged src/modified.txt, status M"]'),
        ).toBeNull();
        await act(async () => button("Expand src").click());
      }

      const newFile = button("Untracked src/new.txt, status ?");
      await act(async () => newFile.click());
      expect(selectChange).toHaveBeenLastCalledWith(
        expect.objectContaining({ path: "src/new.txt", kind: "untracked" }),
        "untracked",
      );

      const newCheckbox = container.querySelector<HTMLInputElement>(
        '[aria-label="Select untracked src/new.txt"]',
      )!;
      const trackedCheckbox = container.querySelector<HTMLInputElement>(
        '[aria-label="Select unstaged src/modified.txt"]',
      )!;

      expect(newCheckbox.checked).toBe(true);
      await act(async () => trackedCheckbox.click());
      await act(async () => button("Stage 2 selected files").click());
      expect(stage).toHaveBeenLastCalledWith(["src/modified.txt", "src/new.txt"]);
      await act(async () =>
        newFile.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true })),
      );

      const discard = Array.from(
        document.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'),
      ).find((item) => item.textContent === "Discard selected changes...")!;

      expect(discard).toBeTruthy();
      await act(async () => discard.click());
      expect(previewDiscard).toHaveBeenCalledWith("repo", ["src/modified.txt", "src/new.txt"]);
      await act(async () =>
        Array.from(document.querySelectorAll<HTMLButtonElement>("button"))
          .find((item) => item.textContent === "Cancel")!
          .click(),
      );

      await act(async () =>
        useSessionStore.getState().setView("repo", {
          files: { ...defaultFileView(), mode, query: "new.txt" },
        }),
      );
      expect(container.textContent).toContain("Unstaged1Stage all");
      await act(async () => button("Stage all").click());
      expect(stage).toHaveBeenLastCalledWith(["src/new.txt"]);
    } finally {
      await act(async () => root.unmount());
      await useSessionStore.getState().flush();
      container.remove();
      useRepositoryStore.setState(previous);
      useSessionStore.setState(session);
      vi.unstubAllGlobals();
    }
  },
);
