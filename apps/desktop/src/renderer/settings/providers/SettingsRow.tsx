import { type ReactNode, useId } from "react";

interface SettingsRowProps {
  readonly title: ReactNode;
  readonly description?: ReactNode;
  /** The row's buttons or picker, at the end of the row, or under the words when it is narrow. */
  readonly control?: ReactNode;
  /** The control is too wide to leave the words room, so it stays under them at every width. */
  readonly stacked?: boolean;
  /** A field or a line that needs the row's whole width, under its words. */
  readonly children?: ReactNode;
  readonly part?: string;
  /** Its title's level: a row of a section's group is under the section's own heading. */
  readonly heading?: "h3" | "h4";
}

/** A quiet button that is off looks sunken, so it does not read as one the person can press. */
export const OFF = "disabled:bg-sunken disabled:text-ink-muted";

const BESIDE =
  "@min-[32rem]/row:grid @min-[32rem]/row:grid-cols-[minmax(8rem,1fr)_auto] @min-[32rem]/row:items-center @min-[32rem]/row:gap-8";

/**
 * One setting: its name and what it does at the start, its control at the end, as T3 Code's rows.
 * Under 32 rem the control drops under the words. Beside them, a wide control wraps before it takes
 * the words' room.
 */
export function SettingsRow(props: SettingsRowProps) {
  const {
    title,
    description,
    control,
    children,
    part,
    stacked = false,
    heading: Title = "h4",
  } = props;
  const heading = useId();
  return (
    <div
      role="group"
      aria-labelledby={heading}
      data-part={part}
      className="@container/row flex flex-col gap-3 px-4 py-3"
    >
      <div className={`flex flex-col gap-3 ${stacked ? "" : BESIDE}`}>
        <div className="flex min-w-0 flex-col gap-1">
          <Title id={heading} className="text-body font-medium text-ink">
            {title}
          </Title>
          {description === undefined ? null : (
            <div className="text-small text-pretty text-ink-muted">{description}</div>
          )}
        </div>
        {control === undefined ? null : (
          <div className="flex flex-wrap items-center gap-2">{control}</div>
        )}
      </div>
      {children}
    </div>
  );
}
