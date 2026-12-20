import { t } from "@shared/i18n";
import type { SettingValues } from "@shared/preferences/settings";
import { useId, useState } from "react";
import {
  DefinitionList,
  CopyButton,
  TextButton,
  StateMessage,
  Disclosure,
  NoticeBanner,
  RadioCard,
} from "../../../components/ui/index";
import { useRepositoryRead } from "../../../repository/hooks/useRepositoryRead";
import { useAppStore } from "../../../stores/app-store";
import { useScopedSetting } from "../hooks/useScopedSetting";
import { usePreferencesStore } from "../../../stores/preferences-store";

export function GitEngineSettings() {
  const [inspect, setInspect] = useState(false);
  const details = useRepositoryRead(() => window.eda.app.gitDiagnostics(), inspect ? true : null);
  const groupName = useId();
  const engine = useAppStore((state) => state.gitEngine);
  const setting = useScopedSetting("gitEngine", "application");
  const saving = usePreferencesStore((state) => state.saving);
  const [pending, setPending] = useState<{
    confirmed: typeof setting.resolved;
    value: SettingValues["gitEngine"];
  } | null>(null);
  const selected = pending?.confirmed === setting.resolved ? pending.value : setting.resolved.value;

  const source =
    engine?.source === "bundled"
      ? t("gitEngineSettings.bundledGit")
      : engine?.source === "custom"
        ? t("settings.tools.git")
        : t("gitEngineSettings.systemGit");

  const version = (value: string) =>
    /^\d+(?:\.\d+){1,4}/.exec(value)?.[0] ?? t("aboutSettings.unknown");

  const summary =
    engine &&
    details.value &&
    [
      source + " " + version(engine.version),
      details.value.lfsVersion
        ? "Git LFS " + version(details.value.lfsVersion)
        : t("gitDiagnostics.lfsMissing"),
      details.value.platform,
    ].join(" · ");

  const choose = async (value: SettingValues["gitEngine"]) => {
    const choice = { confirmed: setting.resolved, value };
    setPending(choice);
    if (!(await setting.set(value))) {
      setPending((current) => (current === choice ? null : current));
    }
  };

  return (
    <section className="space-y-3">
      <h2 className="text-sm font-medium">{t("settings.gitEngineSettings.gitInstallation")}</h2>
      <p className="text-xs leading-relaxed text-text-secondary">
        {t("settings.gitEngineSettings.chooseTheGitInstallationUsedByEveryProfile")}
      </p>
      <fieldset disabled={setting.unavailable || saving} aria-busy={setting.reading || saving}>
        <div
          role="radiogroup"
          aria-label={t("settings.gitEngineSettings.gitInstallation")}
          className="grid gap-2 sm:grid-cols-2"
        >
          {(
            [
              {
                value: "bundled",
                label: t("settings.gitEngineSettings.bundledGitRecommended"),
                description: t("settings.gitEngineSettings.includedWithEdaAndReadyToUse"),
              },
              {
                value: "custom",
                label: t("settings.tools.git"),
                description: t("settings.tools.gitHint"),
              },
              {
                value: "system",
                label: t("settings.gitEngineSettings.systemGitPath"),
                description: t(
                  "settings.gitEngineSettings.useYourInstalledGitWithBundledGitAsAFallback",
                ),
              },
            ] as const
          ).map((option) => (
            <RadioCard
              key={option.value}
              name={groupName}
              value={option.value}
              checked={selected === option.value}
              onChange={() => void choose(option.value)}
            >
              <div className="min-w-0 flex-1 space-y-1">
                <p className="text-sm font-medium">{option.label}</p>
                <p aria-hidden="true" className="text-xs leading-relaxed text-text-secondary">
                  {option.description}
                </p>
              </div>
              <span
                aria-hidden="true"
                className="radio-control"
                data-checked={selected === option.value}
              />
            </RadioCard>
          ))}
        </div>
      </fieldset>
      <p className="text-xs text-text-secondary">
        {t("settings.gitEngineSettings.changesTakeEffectAfterRestartingEda")}
      </p>
      {engine ? (
        <Disclosure
          title={t("settings.gitEngineSettings.runningGitDetails")}
          onToggle={(event) => setInspect(event.currentTarget.open)}
        >
          <div className="mt-3 space-y-3">
            {summary && (
              <div className="flex items-center gap-2 text-xs">
                <span className="selectable">{summary}</span>
                <CopyButton label={t("gitDiagnostics.copySummary")} value={summary} />
              </div>
            )}

            <DefinitionList
              items={[
                { label: t("settings.gitEngineSettings.version"), value: `Git ${engine.version}` },
                {
                  label: t("settings.gitEngineSettings.installation"),
                  value: source,
                },
                {
                  label: t("settings.gitEngineSettings.executable"),
                  value: (
                    <span className="font-mono text-xs">
                      {details.value?.executable ?? engine.path}
                    </span>
                  ),
                },
                ...(details.value
                  ? [
                      ...(details.value.wsl
                        ? [
                            {
                              label: t("diagnostics.wsl"),
                              value: t(
                                details.value.wsl === "wslg"
                                  ? "diagnostics.wslg"
                                  : "diagnostics.wslLinux",
                              ),
                            },
                          ]
                        : []),
                      { label: t("gitDiagnostics.platform"), value: details.value.platform },
                      {
                        label: t("gitDiagnostics.commands"),
                        value: details.value.commands.join(", "),
                      },
                      {
                        label: t("gitDiagnostics.lfs"),
                        value: details.value.lfsVersion ?? t("gitDiagnostics.lfsMissing"),
                      },
                      {
                        label: t("gitDiagnostics.build"),
                        value: (
                          <Disclosure title={t("gitDiagnostics.showBuild")}>
                            <pre className="selectable max-h-48 overflow-auto whitespace-pre-wrap break-all text-xs">
                              {details.value.build}
                            </pre>
                          </Disclosure>
                        ),
                      },
                    ]
                  : []),
              ]}
            />
            {inspect && !details.value && (
              <StateMessage
                tone={details.error ? "error" : "loading"}
                title={details.error ?? t("gitDiagnostics.loading")}
                action={
                  details.error && (
                    <TextButton onClick={details.retry}>{t("common.retry")}</TextButton>
                  )
                }
              />
            )}
          </div>
        </Disclosure>
      ) : (
        <NoticeBanner tone="warning">
          {t("settings.gitEngineSettings.noGitInstallationDetected")}
        </NoticeBanner>
      )}
    </section>
  );
}
