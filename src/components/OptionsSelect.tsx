import type { ComponentPropsWithoutRef } from "react";

type OptionsSelectProps = ComponentPropsWithoutRef<"select"> & {
  optionCount: number;
  emptyLabel: string;
};

export function OptionsSelect({ optionCount, emptyLabel, children, ...props }: OptionsSelectProps) {
  if (optionCount === 0) {
    return (
      <select {...props} disabled value="">
        <option value="">{emptyLabel}</option>
      </select>
    );
  }
  return <select {...props}>{children}</select>;
}
