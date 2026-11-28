import type { ReactNode, Ref } from "react";
import { PanelControls, type PanelControlsProps } from "./PanelControls";

export function PanelHeader({
  title,
  label,
  headingAs: Heading = "h3",
  headingRef,
  leading,
  children,
  controls,
}: {
  title: ReactNode;
  label?: string;
  headingAs?: "h2" | "h3";
  headingRef?: Ref<HTMLHeadingElement>;
  leading?: ReactNode;
  children?: ReactNode;
  controls?: PanelControlsProps;
}) {
  return (
    <header className="flex h-10 shrink-0 items-center gap-2 border-b border-border-subtle px-3">
      {leading}
      <Heading
        ref={headingRef}
        tabIndex={headingRef ? -1 : undefined}
        aria-label={label}
        className="min-w-0 truncate text-sm font-semibold text-text-secondary"
      >
        {title}
      </Heading>
      {children ?? <span className="ml-auto" />}
      {controls && <PanelControls {...controls} />}
    </header>
  );
}
