import { type ReactNode, useId } from "react";

interface SettingsSectionProps {
  readonly title: string;
  /** What the section is for, when its rows do not say. */
  readonly description?: string;
  /** What the section offers beside its title, such as a button that adds a row. */
  readonly action?: ReactNode;
  /** Its rows, drawn in one group with a line between each. */
  readonly children: ReactNode;
  /** A line under the group, such as a choice that was not saved. */
  readonly after?: ReactNode;
  readonly part?: string;
}

/**
 * A titled part of a Settings section, as T3 Code's: the title over a bordered group of rows.
 * Its title starts on the line its rows' words start on, in a row as tall as a button, so a
 * section with an action beside its title, such as Providers, keeps the same line.
 */
export function SettingsSection({
  title,
  description,
  action,
  children,
  after,
  part,
}: SettingsSectionProps) {
  const heading = useId();
  return (
    <section aria-labelledby={heading} data-part={part} className="flex flex-col gap-3">
      <div className="flex flex-col gap-1 px-4">
        <div className="flex min-h-8 items-center justify-between gap-4">
          <h2 id={heading} className="text-heading font-medium text-ink">
            {title}
          </h2>
          {action}
        </div>
        {description === undefined ? null : (
          <p className="text-small text-pretty text-ink-muted">{description}</p>
        )}
      </div>
      <div className="flex flex-col divide-y divide-line rounded-card border border-line bg-raised">
        {children}
      </div>
      {after}
    </section>
  );
}
