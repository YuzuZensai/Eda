import { SettingsSelect } from "../SettingsSelect";
import { getLocale, supportedLocales, t } from "@shared/i18n";
import { useScopedSetting } from "../hooks/useScopedSetting";
import { usePreferencesStore } from "../../../stores/preferences-store";

export function LanguageSettings() {
  const language = useScopedSetting("language", "application");
  const saving = usePreferencesStore((state) => state.saving);

  return (
    <SettingsSelect
      label={t("settings.language.label")}
      description={
        <>
          <p>{t("settings.language.description")}</p>
          <p className="text-xs text-text-tertiary">
            {t("settings.language.restart", {
              language:
                new Intl.DisplayNames([getLocale()], { type: "language" }).of(getLocale()) ??
                getLocale(),
            })}
          </p>
        </>
      }
      value={language.resolved.value}
      onValueChange={(value) => void language.set(value)}
      disabled={language.unavailable || saving}
    >
      <option value="system">{t("settings.language.system")}</option>
      {supportedLocales.map((locale) => (
        <option key={locale} value={locale} lang={locale}>
          {new Intl.DisplayNames([locale], { type: "language" }).of(locale) ?? locale}
        </option>
      ))}
    </SettingsSelect>
  );
}
