import { redactDiagnostic } from "@shared/diagnostics";
import { t } from "@shared/i18n";
import { useState } from "react";
import { CodeBlock, CopyButton, Dialog, Disclosure, TextButton } from "../../components/ui/index";

export function GitOutput({ output }: { output: string }) {
  const [open, setOpen] = useState(false);
  const [large, setLarge] = useState(false);

  if (!output.trim()) return null;

  const label = t("activityPanel.operationOutput");
  const text = open || large ? redactDiagnostic(output.trim()) : "";
  const copy = <CopyButton value={text} label={t("activityPanel.copyOutput")} />;

  return (
    <Disclosure
      title={t("activityPanel.showOutput")}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      {open && (
        <>
          <div className="flex items-center justify-end gap-2">
            {copy}
            <TextButton onClick={() => setLarge(true)}>
              {t("activityPanel.expandOutput")}
            </TextButton>
          </div>

          <CodeBlock label={label} wrap className="max-h-32">
            {text}
          </CodeBlock>
        </>
      )}

      {large && (
        <Dialog title={label} wide onClose={() => setLarge(false)} footer={copy}>
          <CodeBlock label={label} wrap className="max-h-[65vh]">
            {text}
          </CodeBlock>
        </Dialog>
      )}
    </Disclosure>
  );
}
