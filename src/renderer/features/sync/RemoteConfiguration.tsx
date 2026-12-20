import { t } from "@shared/i18n";
import type { RemoteChange, RemoteSummary } from "@shared/integrations/remotes";
import { ActionsMenu, Button, Input, Skeleton } from "../../components/ui/index";

export function RemoteConfiguration({
  remotes,
  edit,
  busy: actionBusy,
  loading = false,
  onEdit,
  onRemove,
  onSave,
}: {
  remotes: RemoteSummary[];
  edit: RemoteChange | null;
  busy: boolean;
  loading?: boolean;
  onEdit: (change: RemoteChange | null) => void;
  onRemove: (name: string) => void;
  onSave: () => void;
}) {
  const busy = actionBusy || loading;
  const newName = edit?.kind === "rename" ? edit.to.trim() : edit?.name.trim();

  const duplicate =
    (edit?.kind === "add" || (edit?.kind === "rename" && newName !== edit.name)) &&
    remotes.some((item) => item.name === newName);

  const invalid =
    !newName ||
    duplicate ||
    (edit?.kind === "rename" && newName === edit.name) ||
    (!!edit && "url" in edit && !edit.url.trim());

  return (
    <>
      <div className="space-y-3">
        {(loading && !remotes.length
          ? [{ name: "loading", fetchUrls: [], pushUrls: [] }]
          : remotes
        ).map((item) => (
          <div key={item.name} className="border-b border-border-subtle pb-3 text-xs">
            <div className="font-medium">
              {loading ? <Skeleton className="h-4 w-24" /> : item.name}
            </div>

            {loading ? (
              <Skeleton className="h-4 w-3/4" />
            ) : !item.pushUrls.length ||
              (item.fetchUrls.length === item.pushUrls.length &&
                item.fetchUrls.every((url, index) => item.pushUrls[index] === url)) ? (
              <p className="selectable break-all text-text-secondary">
                {t("remotes.same", { url: item.fetchUrls.join(", ") })}
              </p>
            ) : (
              <>
                <p className="selectable break-all text-text-secondary">
                  {t("remotes.remoteConfiguration.fetch", { fetchUrls: item.fetchUrls.join(", ") })}
                </p>
                <p className="selectable break-all text-text-secondary">
                  {t("remotes.remoteConfiguration.push", { pushUrls: item.pushUrls.join(", ") })}
                </p>
              </>
            )}

            <div className="mt-2 flex flex-wrap gap-1">
              <Button
                size="sm"
                disabled={busy}
                onClick={() =>
                  onEdit({
                    kind: "url",
                    name: item.name,
                    url: item.fetchUrls[0] ?? "",
                    push: false,
                  })
                }
              >
                {t("remotes.remoteConfiguration.editFetchUrl")}
              </Button>

              <ActionsMenu
                label={t("remotes.more", { name: item.name })}
                disabled={busy}
                items={[
                  {
                    label: t("remotes.remoteConfiguration.editPushUrl"),
                    onSelect: () =>
                      onEdit({
                        kind: "url",
                        name: item.name,
                        url: item.pushUrls[0] ?? item.fetchUrls[0] ?? "",
                        push: true,
                      }),
                  },
                  {
                    label: t("remotes.remoteConfiguration.rename"),
                    onSelect: () => onEdit({ kind: "rename", name: item.name, to: item.name }),
                  },
                  { label: t("common.remove"), danger: true, onSelect: () => onRemove(item.name) },
                ]}
              />
            </div>
          </div>
        ))}
      </div>

      {!edit ? (
        <Button
          size="sm"
          disabled={busy}
          onClick={() =>
            onEdit({
              kind: "add",
              name: remotes.some((item) => item.name === "origin") ? "" : "origin",
              url: "",
            })
          }
        >
          {t("remotes.remoteConfiguration.addRemote")}
        </Button>
      ) : (
        <div className="space-y-2 rounded border border-border-default p-3">
          <p className="text-sm font-medium">
            {edit.kind === "add"
              ? t("remotes.remoteConfiguration.addRemote")
              : t("remotes.remoteConfiguration.edit", { name: edit.name })}
            {edit.kind === "url" && (
              <>
                {" "}
                ·{" "}
                {t(
                  edit.push
                    ? "remotes.remoteConfiguration.editPushUrl"
                    : "remotes.remoteConfiguration.editFetchUrl",
                )}
              </>
            )}
          </p>

          {edit.kind === "add" && (
            <label className="block space-y-1 text-xs text-text-secondary">
              <span>{t("remotes.remoteConfiguration.remoteName")}</span>{" "}
              <Input
                disabled={busy}
                value={edit.name}
                onChange={(event) => onEdit({ ...edit, name: event.target.value })}
              />
            </label>
          )}

          {(edit.kind === "add" || edit.kind === "url") && (
            <label className="block space-y-1 text-xs text-text-secondary">
              <span>{t("remotes.remoteConfiguration.remoteUrl")}</span>{" "}
              <Input
                disabled={busy}
                value={edit.url}
                onChange={(event) => onEdit({ ...edit, url: event.target.value })}
                placeholder={t("remotes.remoteConfiguration.httpsHostOwnerRepositoryGit")}
              />
            </label>
          )}

          {edit.kind === "rename" && (
            <label className="block space-y-1 text-xs text-text-secondary">
              <span>{t("remotes.remoteConfiguration.newRemoteName")}</span>{" "}
              <Input
                disabled={busy}
                value={edit.to}
                onChange={(event) => onEdit({ ...edit, to: event.target.value })}
              />
            </label>
          )}

          {duplicate && <p role="alert">{t("remotes.duplicate")}</p>}

          <div className="flex gap-2">
            <Button variant="primary" disabled={invalid || busy} onClick={onSave}>
              {t("remotes.remoteConfiguration.saveRemote")}
            </Button>
            <Button variant="quiet" disabled={busy} onClick={() => onEdit(null)}>
              {t("common.cancel")}
            </Button>
          </div>
        </div>
      )}
    </>
  );
}
