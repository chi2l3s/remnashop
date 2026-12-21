import type { ReactNode } from "react";
import { LiquidGlassRadio } from "./components/liquid-glass-radio";

export function ChoiceCard({
  value,
  children,
  disabled,
}: {
  value: string;
  children: ReactNode;
  disabled?: boolean;
}) {
  return (
    <LiquidGlassRadio className="choice-row" value={value} disabled={disabled}>
      {children}
    </LiquidGlassRadio>
  );
}
