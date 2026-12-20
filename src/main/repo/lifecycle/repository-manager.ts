import { nullIfFileMissing } from "../../filesystem/missing-file";
import { assertRepositoryContext } from "./repository-context";
import { errorText } from "@shared/error-codes";
import { GitError } from "@shared/errors";
import { t } from "@shared/i18n";
import type { Identity } from "@shared/identity/identity";
import type { InitRepositoryOptions, RepositorySummary } from "@shared/repository/repository";
import { lstat, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import type { GitService } from "../../git/git-service";
import { mapGitReads } from "../../git/execution/map-git-reads";
import { assertValidRefName } from "../../git/validation";
import type { IdentityManager } from "../../identity/identity-manager";
import type { IdentityRepository } from "../../persistence/identity-repository";
import type { RepositoryRow } from "../../persistence/schema";
import type { RepositoryMemberships } from "../../persistence/repository-memberships";
import { initFiles } from "./init-files";

export class RepositoryManager {
  constructor(
    private readonly memberships: RepositoryMemberships,
    private readonly git: GitService,
    private readonly identity: IdentityManager,
    private readonly identities: IdentityRepository,
  ) {}

  async listForActiveIdentity(): Promise<RepositorySummary[]> {
    const active = this.identity.getActive();

    if (!active) return [];

    const rows = this.memberships.list(active.id);

    return mapGitReads(rows, async (row) => {
      try {
        return await this.summary(row, await this.git.isRepository(row.path));
      } catch (error) {
        if (!(error instanceof GitError) || error.kind === "git-not-found") throw error;

        return {
          ...toSummary(row),
          available: false,
          ...(error.kind !== "not-a-repository" && { unavailableReason: error.message }),
        };
      }
    });
  }

  async open(
    path: string,
    captured?: Identity,
    beforeRegister?: (root: string) => Promise<void>,
  ): Promise<RepositorySummary> {
    const active = captured ?? this.requireActiveIdentity(t("operations.openRepository"));
    const entry = await lstat(path).catch(() => null);

    if (entry?.isFile()) path = dirname(path);

    path = await this.authorizeOpen(path);
    if (!(await this.git.isRepository(path))) {
      throw new GitError({
        kind: "not-a-repository",
        operation: t("operations.openRepository"),
        message: errorText("main.repositoryManager.isNotAGitRepository", { path: path }),
        suggestedAction: errorText(
          "main.repositoryManager.chooseAFolderContainingAGitRepositoryOrInitializeOneHere",
        ),
        repositoryPath: path,
      });
    }

    const root = await this.git.resolveRepositoryRoot(path);

    await beforeRegister?.(root);

    return this.register(root, active);
  }

  private async authorizeOpen(path: string): Promise<string> {
    const looksBare =
      (await lstat(join(path, "HEAD")).catch(() => null))?.isFile() &&
      (await lstat(join(path, "objects")).catch(() => null))?.isDirectory();
    if (looksBare) {
      const bare = await this.git.exec(["--git-dir=" + path, "rev-parse", "--is-bare-repository"], {
        operation: t("operations.openRepository"),
        env: { configScope: "none" },
        maxStdoutBytes: 128,
      });
      if (bare.stdout.trim() === "true")
        throw new GitError({
          kind: "invalid-input",
          operation: t("operations.openRepository"),
          message: errorText("repositoryFormat.bare"),
        });
    }
    if (!this.git.trust) return path;
    const root = await this.git.trust.findRoot(path);
    if (!root) return path;
    await this.git.trust.authorize(root);
    return root;
  }

  async init(
    path: string,
    options: InitRepositoryOptions = {
      branch: "main",
      readme: false,
      ignore: "none",
      license: "none",
    },
  ): Promise<RepositorySummary> {
    const active = this.requireActiveIdentity(t("operations.createRepository"));

    return this.identity.serialize(async () => {
      if (!this.identities.findById(active.id))
        throw new GitError({
          kind: "invalid-input",
          operation: t("operations.createRepository"),
          message: errorText("main.repositoryManager.theOriginatingProfileNoLongerExists"),
        });

      assertValidRefName(options.branch, t("operations.createRepository"));

      if (options.branch === "HEAD")
        throw new GitError({
          kind: "invalid-input",
          operation: t("operations.createRepository"),
          message: errorText("main.repositoryManager.headIsReservedChooseABranchName"),
        });

      if (
        (this.git.trust && (await this.git.trust.findRoot(path))) ||
        (await this.git.isRepository(path))
      ) {
        throw new GitError({
          kind: "invalid-input",
          operation: t("operations.createRepository"),
          message: errorText("main.repositoryManager.isAlreadyAGitRepository", { path: path }),
          suggestedAction: errorText("main.repositoryManager.openItInsteadOrChooseAnEmptyFolder"),
          repositoryPath: path,
        });
      }

      const files = initFiles(options, basename(path), active.gitName);

      for (const name of Object.keys(files)) {
        const existing = await lstat(join(path, name)).catch(nullIfFileMissing);

        if (existing)
          throw new GitError({
            kind: "invalid-input",
            operation: t("operations.createRepository"),
            message: errorText(
              "main.repositoryManager.alreadyExistsDeselectItToPreserveTheExistingFile",
              {
                name: name,
              },
            ),
          });
      }

      await this.git.exec(["init", "-b", options.branch], {
        cwd: path,
        operation: t("operations.createRepository"),
      });

      for (const [name, content] of Object.entries(files))
        await writeFile(join(path, name), content, { flag: "wx" });

      await this.git.trust?.rememberCreated(path);
      const root = await this.git.resolveRepositoryRoot(path);

      await this.identity.applyToRepository(root, active);

      return this.register(root, active);
    });
  }

  async relocate(id: string, path: string): Promise<RepositorySummary> {
    const captured = this.resolveActiveRepository(id);

    return this.identity.serialize(async () => {
      const current = assertRepositoryContext(this, captured, t("operations.locateRepository"));

      if (await this.git.isRepository(current.path)) {
        throw new GitError({
          kind: "invalid-input",
          operation: t("operations.locateRepository"),
          message: errorText(
            "main.repositoryManager.theSavedRepositoryIsStillAvailableOpenTheOtherFolderSeparately",
          ),
        });
      }

      path = await this.authorizeOpen(path);
      if (!(await this.git.isRepository(path))) {
        throw new GitError({
          kind: "not-a-repository",
          operation: t("operations.locateRepository"),
          message: errorText("main.repositoryManager.chooseTheMovedGitRepositorySFolder"),
        });
      }

      const root = await this.git.resolveRepositoryRoot(path);
      const owned = this.memberships.list(captured.identityId);
      const samePath = (left: string, right: string) =>
        process.platform === "win32" ? left.toLowerCase() === right.toLowerCase() : left === right;

      if (owned.some((row) => row.id !== id && samePath(row.path, root))) {
        throw new GitError({
          kind: "invalid-input",
          operation: t("operations.locateRepository"),
          message: errorText("main.repositoryManager.thisProfileAlreadyListsThatFolderItsSeparate"),
        });
      }

      const row = owned.find((candidate) => candidate.id === id)!;
      const updated = {
        ...row,
        path: root,
        name: row.name === basename(row.path) ? basename(root) : row.name,
      };

      this.memberships.relocate(id, updated.path, updated.name);

      return this.summary(updated, true);
    });
  }

  remove(id: string): void {
    const repository = this.resolveActiveRepository(id);

    this.memberships.remove(repository.id, repository.identityId);
  }

  assertCurrentRepository(expected: Pick<RepositorySummary, "id" | "path" | "identityId">) {
    assertRepositoryContext(this, expected);
  }

  assertRegisteredRepository(expected: Pick<RepositorySummary, "id" | "path" | "identityId">) {
    // Queued writes stay with their original profile across profile switches.
    if (this.memberships.find(expected.id, expected.identityId)?.path !== expected.path)
      throw new GitError({
        kind: "invalid-input",
        operation: t("operations.writeRepository"),
        message: errorText("main.repositoryManager.theRepositoryChangedRefreshAndTryAgain"),
      });
  }

  resolveActiveRepository(id: string): { id: string; identityId: string; path: string } {
    const active = this.requireActiveIdentity(t("operations.accessRepository"));
    const row = this.memberships.find(id, active.id);

    if (!row) {
      throw new GitError({
        kind: "invalid-input",
        operation: t("operations.accessRepository"),
        message: errorText("main.repositoryManager.thatRepositoryDoesNotBelongToTheActiveIdentity"),
        suggestedAction: errorText(
          "main.repositoryManager.switchToItsOwningIdentityOrRefreshTheRepositoryList",
        ),
      });
    }

    return row;
  }

  private async register(root: string, identity: Identity): Promise<RepositorySummary> {
    const row = this.memberships.register(root, identity.id);

    return this.summary(row, true);
  }

  private async summary(row: RepositoryRow, available: boolean): Promise<RepositorySummary> {
    return {
      ...toSummary(row),
      available,
      ...(available && this.git.trust ? { trusted: await this.git.trust.isTrusted(row.path) } : {}),
    };
  }

  updateMetadata(id: string, name: string, favourite: boolean): void {
    this.resolveActiveRepository(id);

    const trimmed = name.trim();

    if (!trimmed || trimmed.length > 120 || /[\x00-\x1f\x7f]/.test(trimmed))
      throw new GitError({
        kind: "invalid-input",
        operation: t("operations.updateRepository"),
        message: errorText(
          "main.repositoryManager.useARepositoryNameBetween1And120CharactersWithout",
        ),
      });

    this.memberships.updateMetadata(id, trimmed, favourite);
  }

  private requireActiveIdentity(operation: string): Identity {
    const active = this.identity.getActive();

    if (!active) {
      throw new GitError({
        kind: "invalid-input",
        operation,
        message: errorText("main.repositoryManager.noIdentityIsActive"),
        suggestedAction: errorText(
          "main.repositoryManager.createOrSelectAnIdentityFirstBecauseRepositories",
        ),
      });
    }

    return active;
  }
}

function toSummary(row: RepositoryRow): Omit<RepositorySummary, "available"> {
  return {
    id: row.id,
    identityId: row.identityId,
    name: row.name,
    path: row.path,
    favourite: row.favourite === 1,
    ...(row.lastOpenedAt !== null && { lastOpenedAt: row.lastOpenedAt }),
  };
}
