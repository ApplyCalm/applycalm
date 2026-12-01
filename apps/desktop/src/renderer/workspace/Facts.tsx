import { Check } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { dayMonth, moneyRange } from "../format.ts";
import { useLanguage } from "../i18n.ts";
import type { Application } from "../preview/model.ts";
import { Icon } from "../ui/Icon.tsx";
import { routeWord } from "./words.ts";

function Fact({ name, children }: { readonly name: string; readonly children: ReactNode }) {
  return (
    <div className="flex h-6 items-center gap-1.5 rounded-chip border border-line px-2 text-small">
      <dt className="text-ink-muted">{name}</dt>
      <dd className="flex items-center gap-1">{children}</dd>
    </div>
  );
}

/** What the chips read. An application sent by email or through a job board has no site. */
type FactsOf = Pick<
  Application,
  "route" | "siteConfirmed" | "deadline" | "salary" | "location" | "cvVersion"
> & { readonly site?: string };

/** The application's facts as labelled chips, as in Linear. A fact it lacks is left out. */
export function Facts({ application }: { readonly application: FactsOf }) {
  const { t } = useTranslation();
  const language = useLanguage();
  return (
    <dl aria-label={t("workspace.facts")} className="flex flex-wrap gap-1.5">
      <Fact name={t("facts.route")}>{routeWord(t, application.route)}</Fact>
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
        <Fact name={t("facts.deadline")}>{dayMonth(application.deadline, language)}</Fact>
      )}
      {application.salary === undefined ? null : (
        <Fact name={t("facts.salary")}>
          <bdi className="tabular-nums">{moneyRange(application.salary, language)}</bdi>
        </Fact>
      )}
      <Fact name={t("facts.location")}>
        <bdi>{application.location}</bdi>
      </Fact>
      {application.cvVersion === undefined ? null : (
        <Fact name={t("facts.cv")}>
          <bdi>{application.cvVersion}</bdi>
        </Fact>
      )}
    </dl>
  );
}
