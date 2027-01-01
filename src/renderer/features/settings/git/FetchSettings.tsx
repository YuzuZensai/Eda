import { SettingsSelect } from "../SettingsSelect";
import { t } from "@shared/i18n";
import { useState } from "react";
import { useScopedSetting } from "../hooks/useScopedSetting";
import { usePreferencesStore } from "../../../stores/preferences-store";
import { GitPreferenceCheckbox } from "./GitPreferenceCheckbox";

export function FetchSettings({ repositoryId }: { repositoryId?: string }) {
  const override = useScopedSetting("backgroundFetchMinutes", "repository", repositoryId);
  const inherited = useScopedSetting("backgroundFetchMinutes", "application");
  const interval = repositoryId ? override : inherited;
  const saving = usePreferencesStore((state) => state.saving);
  const [busy, setBusy] = useState(false);
  const label = (minutes: number) =>
    minutes
      ? t("settings.fetchSettings.everyMinutes", { minutes: minutes })
      : t("settings.fetchSettings.off");
  return (
    <div className="space-y-6">
      <SettingsSelect
        label={t("settings.fetchSettings.backgroundFetch")}
        aria-label={t("settings.fetchSettings.backgroundFetchInterval")}
        description={t(
          "settings.fetchSettings.fetchOpenRepositoriesInTheActiveProfileWhileEdaIsRunning",
        )}
        disabled={saving || busy || interval.unavailable || inherited.unavailable}
        value={repositoryId && interval.following ? "inherit" : String(interval.resolved.value)}
        onValueChange={(value) => {
          setBusy(true);
          void (value === "inherit" ? interval.reset() : interval.set(Number(value))).finally(() =>
            setBusy(false),
          );
        }}
      >
        {repositoryId && (
          <option value="inherit">
            {t("settings.fetchSettings.useGlobalDefault", {
              value1: label(inherited.resolved.value),
            })}
          </option>
        )}
        {[...new Set([0, 1, 5, 10, 15, 30, 60, interval.resolved.value])]
          .sort((a, b) => a - b)
          .map((minutes) => (
            <option key={minutes} value={String(minutes)}>
              {label(minutes)}
            </option>
          ))}
      </SettingsSelect>

      {repositoryId && (
        <div className="space-y-4 border-t border-border-subtle pt-6">
          <h2 className="text-sm font-medium">{t("settings.fetchSettings.fetchDefaults")}</h2>

          <GitPreferenceCheckbox
            settingKey="fetchPrune"
            className="flex w-full"
            repositoryId={repositoryId}
            label={t("settings.fetchSettings.pruneDeletedRemoteTrackingBranches")}
            description={t(
              "settings.fetchSettings.pruningRemovesStaleTrackingReferencesLocalBranchesArePreserved",
            )}
          />

          <GitPreferenceCheckbox
            settingKey="predictUpstreamConflicts"
            className="flex w-full"
            repositoryId={repositoryId}
            label={t("mergePrediction.preference")}
          />

          <GitPreferenceCheckbox
            settingKey="fetchTags"
            className="flex w-full"
            repositoryId={repositoryId}
            label={t("settings.fetchSettings.fetchAllTags")}
            description={t("settings.fetchSettings.tagFetchDescription")}
          />
        </div>
      )}
    </div>
  );
}
