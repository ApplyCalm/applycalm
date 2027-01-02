import { type ReactNode, useId } from "react";

/** A part of an import's review under its heading. */
export function Section({
  title,
  children,
}: {
  readonly title: string;
  readonly children: ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <h2 id={id} className="text-heading font-medium">
        {title}
      </h2>
      {children}
    </section>
  );
}
