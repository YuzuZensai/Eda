import { errorMessage } from "@shared/errors";
import { t, type MessageKey } from "@shared/i18n";
import type { TransportCredentials } from "@shared/integrations/remotes";
import { useState } from "react";
import { Button, Disclosure, ErrorDialog, Field, Input } from "../../components/ui/index";

import { GitOutput } from "./GitOutput";
import { useOperationRecords } from "../../hooks/useOperationRecords";

interface CredentialFieldsProps {
  value: TransportCredentials;
  onChange: (value: TransportCredentials) => void;
  disabled: boolean;
}

export function CredentialFields({
  value,
  onChange,
  disabled,
  shortLabels = false,
  usernameLabel = t("transportFields.username"),
}: CredentialFieldsProps & { shortLabels?: boolean; usernameLabel?: string }) {
  return (
    <>
      <Field label={usernameLabel}>
        {(field) => (
          <Input
            {...field}
            aria-label={shortLabels ? undefined : t("transportFields.hTtpsUsername")}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            disabled={disabled}
            placeholder={t("transportFields.yourGitUsername")}
            value={value.username}
            onChange={(event) => onChange({ ...value, username: event.target.value })}
          />
        )}
      </Field>

      <Field label={t("transportFields.accessToken")}>
        {(field) => (
          <Input
            {...field}
            aria-label={shortLabels ? undefined : t("transportFields.hTtpsToken")}
            type="password"
            autoComplete="off"
            spellCheck={false}
            disabled={disabled}
            placeholder={t("transportFields.pasteYourAccessToken")}
            value={value.password}
            onChange={(event) => onChange({ ...value, password: event.target.value })}
          />
        )}
      </Field>
    </>
  );
}

export function TransportFields({ value, onChange, disabled }: CredentialFieldsProps) {
  return (
    <Disclosure
      title={t("transportFields.hTtpsAuthentication")}
      className="rounded border border-border-subtle p-3 text-xs"
    >
      <div className="mt-3 space-y-3">
        <p className="text-text-tertiary">
          {t("transportFields.forPrivateHttpsRepositoriesEnterYourUsernameAnd")}
        </p>
        <CredentialFields value={value} onChange={onChange} disabled={disabled} />
      </div>
    </Disclosure>
  );
}

export function TransferProgress({
  repositoryId,
  kindKey,
  showDetails = true,
  label,
}: {
  repositoryId?: string;
  kindKey: MessageKey;
  showDetails?: boolean;
  label?: string;
}) {
  const { records } = useOperationRecords();
  const [error, setError] = useState<string | null>(null);

  const record = records.find(
    (item) =>
      item.kindKey === kindKey &&
      (!repositoryId || item.repositoryId === repositoryId) &&
      item.cancellable,
  );

  const phase = record?.output
    .match(
      /(?:Receiving objects|Resolving deltas|Counting objects|Compressing objects|Writing objects|Updating files):\s*\d+%/gi,
    )
    ?.at(-1);

  return (
    <div className="space-y-2 text-xs text-text-secondary">
      {showDetails && (
        <p role="status">
          {label ?? record?.message ?? t("transportFields.preparingOperation")}
          {phase && " · " + phase}
        </p>
      )}

      {record && (
        <Button
          size="sm"
          onClick={() =>
            void window.eda.operations.cancel(record.id).then((result) => {
              if (!result.ok) setError(errorMessage(result.error));
            })
          }
        >
          {t("common.cancelOperation")}
        </Button>
      )}

      {showDetails && record?.output && <GitOutput output={record.output} />}

      {error && <ErrorDialog onDismiss={() => setError(null)}>{error}</ErrorDialog>}
    </div>
  );
}
