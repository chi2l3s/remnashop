import {
  LiquidGlassButton,
  type LiquidGlassButtonProps,
} from "../liquid-glass-button";

export function Button(props: LiquidGlassButtonProps) {
  const icon = /avatar-button|round-button|copy-action/.test(
    props.className ?? "",
  );
  return (
    <LiquidGlassButton
      renderer="svg"
      material={icon ? "clear" : "tinted"}
      {...props}
    />
  );
}
