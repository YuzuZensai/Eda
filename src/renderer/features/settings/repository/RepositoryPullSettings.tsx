import { SettingsSelect } from "../SettingsSelect";
import { t } from "@shared/i18n";
import { isPullStrategy } from "@shared/workflows/pull";
import { Button } from "../../../components/ui/index";
import { useScopedSetting } from "../hooks/useScopedSetting";
import { preferenceSource, usePreferencesStore } from "../../../stores/preferences-store";

export function RepositoryPullSettings({ repositoryId }: { repositoryId: string }) {
  const strategy = useScopedSetting("pullStrategy", "repository", repositoryId);
  const saving = usePreferencesStore((state) => state.saving);
  const setting = strategy.resolved;

  return (
    <div className="space-y-3">
      <SettingsSelect
        label={t("settings.repositoryPullSettings.defaultPullStrategy")}
        description={strategy.unavailable ? undefined : preferenceSource(setting)}
        disabled={saving || strategy.unavailable}
        value={setting.value}
        onValueChange={(value) => {
          if (isPullStrategy(value)) void strategy.set(value);
        }}
      >
        <option value="ff">
          {t("settings.repositoryPullSettings.fastForwardIfPossibleOtherwiseMerge")}
        </option>
        <option value="ff-only">{t("settings.repositoryPullSettings.fastForwardOnly")}</option>
        <option value="rebase">{t("settings.repositoryPullSettings.rebaseLocalCommits")}</option>
      </SettingsSelect>
      {setting.source.kind === "repository" && (
        <Button
          size="sm"
          variant="ghost"
          disabled={saving || strategy.unavailable}
          onClick={() => void strategy.reset()}
        >
          {t("settings.repositoryPullSettings.resetToDefault")}
        </Button>
      )}
      {setting.value === "rebase" && (
        <p className="text-xs text-text-secondary">
          {t("settings.repositoryPullSettings.rebaseChangesLocalCommitIDs")}
        </p>
      )}
    </div>
  );
}
