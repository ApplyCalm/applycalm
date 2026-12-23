import type { TFunction } from "i18next";
import { Check } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { count, dayMonth, isolated, type Locale, moneyRange } from "../format.ts";
import { useLocale } from "../i18n.ts";
import type { UsedCv } from "../preview/cv-model.ts";
import type { Application } from "../preview/model.ts";
import { Icon } from "@applycalm/ui";
import { routeWord } from "./words.ts";

export function Fact({ name, children }: { readonly name: string; readonly children: ReactNode }) {
  return (
    <div className="flex h-6 items-center gap-1.5 rounded-chip border border-line px-2 text-small @max-[24em]/facts:shrink-0 @max-[24em]/facts:whitespace-nowrap">
      <dt className="text-ink-muted">{name}</dt>
      <dd className="flex items-center gap-1">{children}</dd>
    </div>
  );
}

/** What the chips read. An application sent by email or through a job board has no site. */
type FactsOf = Pick<
  Application,
  "route" | "siteConfirmed" | "deadline" | "salary" | "location" | "cv"
> & { readonly site?: string };

/** The CV an application uses and the version made for it, such as "Frontend, v1". */
export function cvVersion(t: TFunction, cv: UsedCv, locale: Locale): string {
  return t("facts.cvVersion", { cv: isolated(cv.name), version: count(cv.version, locale) });
}

/** Whether the application has any fact to show yet. A run that has not read the job has none. */
function anyFact(application: FactsOf): boolean {
  const { route, site, deadline, salary, location, cv } = application;
  return [route, site, deadline, salary, location, cv].some((fact) => fact !== undefined);
}

/**
 * The application's facts as labelled chips, as in Linear. A fact it lacks is left out, and with
 * no fact at all the row is left out, so the header keeps no empty gap. In a pane too narrow for the
 * person's text size they would each take a line of the feed's height, so there one line scrolls.
 */
export function Facts({ application }: { readonly application: FactsOf }) {
  const { t } = useTranslation();
  const locale = useLocale();
  if (!anyFact(application)) return null;
  return (
    <div className="@container/facts text-small">
      <dl
        aria-label={t("workspace.facts")}
        className="flex flex-wrap gap-1.5 @max-[24em]/facts:flex-nowrap @max-[24em]/facts:overflow-x-auto @max-[24em]/facts:overscroll-x-contain @max-[24em]/facts:pb-1"
      >
        {application.route === undefined ? null : (
          <Fact name={t("facts.route")}>{routeWord(t, application.route)}</Fact>
        )}
        {application.site === undefined ? null : (
          <Fact name={t("facts.site")}>
            {application.siteConfirmed ? (
              <>
                <Icon icon={Check} className="text-success" />
                {t("facts.siteConfirmed")}
              </>
            ) : (
              t("facts.confirmSite")
            )}
          </Fact>
        )}
        {application.deadline === undefined ? null : (
          <Fact name={t("facts.deadline")}>{dayMonth(application.deadline, locale)}</Fact>
        )}
        {application.salary === undefined ? null : (
          <Fact name={t("facts.salary")}>
            <bdi className="tabular-nums">{moneyRange(application.salary, locale)}</bdi>
          </Fact>
        )}
        {application.location === undefined ? null : (
          <Fact name={t("facts.location")}>
            <bdi>{application.location}</bdi>
          </Fact>
        )}
        {application.cv === undefined ? null : (
          <Fact name={t("facts.cv")}>
            {/* The app's own words around the CV's name, so they keep the app's direction. */}
            <span data-cv-version="">{cvVersion(t, application.cv, locale)}</span>
          </Fact>
        )}
      </dl>
    </div>
  );
}
