import { GlassButton, type GlassButtonProps } from "@zakisheriff/liquid-glass";

export function Button({ className = "", ...props }: GlassButtonProps) {
  const primary = className.includes("primary-button");
  const compact =
    className.includes("round-button") || className.includes("avatar-button");
  return (
    <GlassButton
      type="button"
      className={className}
      variant={
        primary
          ? "filled"
          : className.includes("text-button")
            ? "clear"
            : "glass"
      }
      size={compact && !className.includes("copy-action") ? "md" : "lg"}
      tint={primary ? "#007aff" : undefined}
      shimmer={false}
      {...props}
    />
  );
}
