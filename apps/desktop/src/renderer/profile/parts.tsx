// The parts My profile's sections share: their headings, their Edit and Add, skills and years.
import type { TFunction } from "i18next";
import type { LucideIcon } from "lucide-react";
import { type ReactNode, useId } from "react";
import { year } from "../format.ts";
import type { Language } from "../../shared/settings.ts";
import { FOCUS, Icon } from "@applycalm/ui";

/** When a job ran, such as "2019 to 2022", or "2022 to now" for the job the person holds. */
export function years(t: TFunction, language: Language, from: number, to?: number): string {
  if (to === undefined) return t("profile.toNow", { from: year(from, language) });
  return t("profile.years", { from: year(from, language), to: year(to, language) });
}

/**
 * The years of a row that may lack either, as a CV prints them: a row with no start shows its
 * last year alone, and one with neither shows none.
 */
export function someYears(
  t: TFunction,
  language: Language,
  from: number | undefined,
  to: number | undefined,
): string | undefined {
  if (from !== undefined) return years(t, language, from, to);
  return to === undefined ? undefined : year(to, language);
}

interface ActionLinkProps {
  readonly href: string;
  readonly icon: LucideIcon;
  /** The name read aloud, which says what the action works on. */
  readonly name: string;
  readonly children: ReactNode;
}

/** A small action beside what it changes, such as an entry's Edit. */
export function ActionLink({ href, icon, name, children }: ActionLinkProps) {
  return (
    <a
      href={href}
      aria-label={name}
      className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-control px-2 text-small font-normal text-ink hover:bg-sunken ${FOCUS}`}
    >
      <Icon icon={icon} />
      {children}
    </a>
  );
}

interface SectionProps {
  readonly title: string;
  /** An action at the end of the heading's line, such as Add education. */
  readonly action?: ReactNode;
  readonly children: ReactNode;
}

export function Section({ title, action, children }: SectionProps) {
  const id = useId();
  return (
    <section aria-labelledby={id}>
      <div className="flex items-center gap-4">
        <h2 id={id} className="min-w-0 flex-1 text-heading font-medium">
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Chips({ names }: { readonly names: readonly string[] }) {
  return (
    <ul className="flex flex-wrap gap-1">
      {names.map((name) => (
        <li key={name} className="rounded-chip border border-line px-1.5 text-meta text-ink-muted">
          <bdi>{name}</bdi>
        </li>
      ))}
    </ul>
  );
}

/** A list of rows on a raised card, each parted from the next by a line. */
export function Rows({ children }: { readonly children: ReactNode }) {
  return (
    <ul className="mt-2 flex flex-col divide-y divide-line rounded-card border border-line bg-raised">
      {children}
    </ul>
  );
}
