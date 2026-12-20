import { useState } from "react";
import { errorMessage } from "@shared/errors";
import { t } from "@shared/i18n";
import { submoduleUpdateModes, type SubmoduleListing } from "@shared/repository/repository-read";
import { isOneOf } from "@shared/validation";
import type { SubmoduleAction } from "@shared/repository/repository-write";
import { Checkbox, Disclosure, Field, Input, Select, TextButton } from "../../components/ui/index";

export function SubmoduleTools({
  id,
  listing,
  onChange,
}: {
  id: string;
  listing: SubmoduleListing | null | undefined;
  onChange: () => void;
}) {
  const [newPath, setNewPath] = useState("");
  const [selection, setSelection] = useState("");

  const path =
    listing?.entries.find((entry) => entry.path === selection)?.path ??
    listing?.entries[0]?.path ??
    "";

  const [url, setUrl] = useState("");
  const [recursive, setRecursive] = useState(false);
  const [selectedMode, setMode] = useState<SubmoduleListing["defaultMode"]>();
  const mode = selectedMode ?? listing?.defaultMode ?? "checkout";
  const [busy, setBusy] = useState(false);
  const [confirmedPath, setConfirmedPath] = useState("");

  const confirm = !!path && confirmedPath === path;

  const [notice, setNotice] = useState("");
  const run = async (action: SubmoduleAction) => {
    if (busy) return;
    if (action.kind === "remove" && !confirm) {
      setConfirmedPath(path);
      return;
    }
    setBusy(true);
    setConfirmedPath("");
    setNotice("");
    try {
      const result = await window.eda.repository.changeSubmodule(id, action);

      if (result.ok && action.kind === "add") {
        setSelection(action.path);
        setNewPath("");
        setUrl("");
      }

      setNotice(result.ok ? t("submodules.done") : errorMessage(result.error));
    } catch (error) {
      setNotice(errorMessage(error));
    } finally {
      setBusy(false);
      onChange();
    }
  };
  return (
    <div className="space-y-3 text-sm">
      <Disclosure title={t("submodules.startAdd")}>
        <div className="space-y-2">
          <Field label={t("submodules.url")}>
            {(field) => (
              <Input
                {...field}
                value={url}
                disabled={busy}
                onChange={(e) => setUrl(e.target.value)}
              />
            )}
          </Field>

          <Field label={t("submodules.path")}>
            {(field) => (
              <Input
                {...field}
                value={newPath}
                disabled={busy}
                onChange={(e) => {
                  setNewPath(e.target.value);
                  setConfirmedPath("");
                }}
              />
            )}
          </Field>

          <TextButton
            disabled={busy || !newPath || !url}
            onClick={() => void run({ kind: "add", path: newPath, url })}
          >
            {t("submodules.add")}
          </TextButton>
        </div>
      </Disclosure>

      {path && (
        <div className="space-y-2">
          <Field label={t("submodules.manage")}>
            {(field) => (
              <Select
                {...field}
                value={path}
                disabled={busy}
                onValueChange={(value) => {
                  setSelection(value);
                  setConfirmedPath("");
                }}
              >
                {listing?.entries.map((entry) => (
                  <option key={entry.path} value={entry.path}>
                    {entry.path}
                  </option>
                ))}
              </Select>
            )}
          </Field>

          <Field label={t("submodules.mode")}>
            {(field) => (
              <Select
                {...field}
                value={mode}
                disabled={busy}
                onValueChange={(v) => {
                  if (isOneOf(v, submoduleUpdateModes)) setMode(v);
                }}
              >
                {submoduleUpdateModes.map((item) => (
                  <option key={item} value={item}>
                    {t(`submodules.${item}`)}
                  </option>
                ))}
              </Select>
            )}
          </Field>

          <Checkbox
            checked={recursive}
            disabled={busy}
            onChange={(e) => setRecursive(e.target.checked)}
          >
            {t("submodules.recursive")}
          </Checkbox>

          <div className="flex flex-wrap gap-2">
            {(["init", "update", "sync"] as const).map((kind) => (
              <TextButton
                key={kind}
                disabled={busy || !path}
                onClick={() => void run({ kind, path, mode, recursive })}
              >
                {t(`submodules.${kind}`)}
              </TextButton>
            ))}

            <TextButton disabled={busy || !path} onClick={() => void run({ kind: "remove", path })}>
              {confirm ? t("submodules.confirm", { path }) : t("submodules.remove")}
            </TextButton>
          </div>
        </div>
      )}

      <div className="border-t border-border-subtle pt-3">
        <Checkbox
          checked={listing?.automatic ?? false}
          disabled={busy || !listing}
          onChange={(e) => void run({ kind: "automatic", enabled: e.target.checked })}
        >
          {t("submodules.autoOn")}
        </Checkbox>
        {notice && <p role="status">{notice}</p>}
      </div>
    </div>
  );
}
