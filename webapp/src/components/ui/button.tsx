import {
  Button as IOSButton,
  type ButtonProps,
} from "@ios27_design_system/react";

export function Button({
  className = "",
  children = null,
  ...props
}: Omit<ButtonProps, "children"> & { children?: ButtonProps["children"] }) {
  const primary = className.includes("primary-button");
  const variant = primary
    ? "filled"
    : className.includes("text-button")
      ? "plain"
      : "liquid-glass";
  return (
    <IOSButton
      type="button"
      className={className}
      variant={variant}
      size={primary ? "large" : "medium"}
      {...props}
    >
      {children}
    </IOSButton>
  );
}
