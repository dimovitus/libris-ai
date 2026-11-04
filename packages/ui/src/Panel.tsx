import type { HTMLAttributes, PropsWithChildren } from "react";

export function Panel({
  className = "",
  children,
  ...props
}: PropsWithChildren<HTMLAttributes<HTMLElement>>) {
  return (
    <section className={`libris-panel ${className}`.trim()} {...props}>
      {children}
    </section>
  );
}
