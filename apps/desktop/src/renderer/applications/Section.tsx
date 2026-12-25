import { type ReactNode, useId } from "react";

/** A part of an application's record under its title. */
export function Section({
  title,
  children,
}: {
  readonly title: string;
  readonly children: ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <h3 id={id} className="text-heading font-medium">
        {title}
      </h3>
      {children}
    </section>
  );
}
