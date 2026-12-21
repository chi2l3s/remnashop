import { useId, type ReactNode } from "react";
import { RadioGroupItem } from "@/components/ui/radio-group";

export function ChoiceCard({
  value,
  children,
  disabled,
}: {
  value: string;
  children: ReactNode;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <label className="choice-row" htmlFor={id}>
      {children}
      <RadioGroupItem id={id} value={value} disabled={disabled} />
    </label>
  );
}
