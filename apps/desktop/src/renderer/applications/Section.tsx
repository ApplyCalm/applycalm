import { type ReactNode, type Ref, useId } from "react";

/** A part of an application's record under its title. */
export function Section({
  title,
  titleRef,
  children,
}: {
  readonly title: string;
  /** What gives the title the focus, once a control of the part is gone. */
  readonly titleRef?: Ref<HTMLHeadingElement>;
  readonly children: ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <h3 id={id} ref={titleRef} tabIndex={-1} className="text-heading font-medium outline-none">
        {title}
      </h3>
      {children}
    </section>
  );
}
