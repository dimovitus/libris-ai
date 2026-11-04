import type { ButtonHTMLAttributes, PropsWithChildren } from "react";

export function IconButton({
  className = "",
  children,
  ...props
}: PropsWithChildren<ButtonHTMLAttributes<HTMLButtonElement>>) {
  return (
    <button type="button" className={`libris-icon-btn ${className}`.trim()} {...props}>
      {children}
    </button>
  );
}
