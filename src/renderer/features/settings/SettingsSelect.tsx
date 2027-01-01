import { useId, type ReactNode } from "react";
import { Select, type SelectProps } from "../../components/ui/index";

export function SettingsSelect({
  label,
  description,
  ...props
}: Pick<SelectProps, "value" | "onValueChange" | "children" | "disabled" | "aria-label"> & {
  label: string;
  description?: ReactNode;
}) {
  const id = useId();

  return (
    <div className="@container">
      <div className="grid items-center gap-2 @2xl:grid-cols-[minmax(0,1fr)_19rem] @2xl:gap-6">
        <div className="min-w-0 space-y-1">
          <label htmlFor={id} className="block text-sm font-medium">
            {label}
          </label>
          {description && (
            <div
              id={`${id}-hint`}
              className="space-y-1 text-xs leading-relaxed text-text-secondary"
            >
              {description}
            </div>
          )}
        </div>

        <Select
          {...props}
          id={id}
          aria-describedby={description ? `${id}-hint` : undefined}
          surface="base"
          className="w-full"
        />
      </div>
    </div>
  );
}
