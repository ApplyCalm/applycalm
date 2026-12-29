// The parts My profile's sections share: their headings, their Edit and Add, skills and years.
import type { TFunction } from "i18next";
import type { LucideIcon } from "lucide-react";
import { type ReactNode, useId } from "react";
import { type Locale, year } from "../format.ts";
import { ContentText, FOCUS, Icon } from "@applycalm/ui";
import { linesOf } from "@applycalm/core/profile-forms";

/** When a job ran, such as "2019 to 2022", or "2022 to now" for the job the person holds. */
export function years(t: TFunction, locale: Locale, from: number, to?: number): string {
  if (to === undefined) return t("profile.toNow", { from: year(from, locale) });
  return t("profile.years", { from: year(from, locale), to: year(to, locale) });
}

/**
 * The years of a row that may lack either, as a CV prints them: a row with no start shows its
 * last year alone, and one with neither shows none.
 */
export function someYears(
  t: TFunction,
  locale: Locale,
  from: number | undefined,
  to: number | undefined,
): string | undefined {
  if (from !== undefined) return years(t, locale, from, to);
  return to === undefined ? undefined : year(to, locale);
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
      className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-control px-2 text-small font-normal text-ink hover:bg-lit ${FOCUS}`}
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

/**
 * An entry's or a job's lines, each a paragraph of its own with a small gap before the next, so
 * a line that wraps stays together. The owner chose the gap on 2026-12-08.
 */
export function Lines({ text }: { readonly text: string }) {
  const lines = linesOf(text);
  if (lines.length === 0) return null;
  return (
    <div data-part="lines" className="flex flex-col gap-1 text-small text-ink-muted">
      {lines.map((line, at) => (
        // A person may write one line twice, so its place keeps each key apart.
        <ContentText key={`${at} ${line}`}>{line}</ContentText>
      ))}
    </div>
  );
}

export function Chips({ names }: { readonly names: readonly string[] }) {
  return (
    <ul className="flex flex-wrap gap-1">
      {names.map((name, at) => (
        <li
          key={`${at} ${name}`}
          className="rounded-chip border border-line px-1.5 text-meta text-ink-muted"
        >
          <bdi>{name}</bdi>
        </li>
      ))}
    </ul>
  );
}

/** A fact of the person's, under its name. */
export function Fact({ name, children }: { readonly name: string; readonly children: ReactNode }) {
  return (
    <div className="flex flex-col">
      <dt className="text-small text-ink-muted">{name}</dt>
      <dd className="text-body">{children}</dd>
    </div>
  );
}

/** A fact of several lines, such as the languages, one line each. */
export function FactLines({
  lines,
  dir,
}: {
  readonly lines: readonly string[];
  readonly dir?: "ltr";
}) {
  return (
    <ul>
      {lines.map((line, at) => (
        <li key={`${at} ${line}`}>
          <bdi dir={dir}>{line}</bdi>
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
