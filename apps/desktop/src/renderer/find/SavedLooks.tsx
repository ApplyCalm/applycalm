// The searches the person made for jobs, and the employers they follow, under the box of Find jobs.
import { Button, FOCUS, Icon } from "@applycalm/ui";
import { ChevronRight, LoaderCircle, RotateCcw } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { ListedLook } from "../../shared/find-jobs.ts";
import { EMPLOYERS_ROUTE, useFollowed } from "../employers/use-followed.ts";
import { count, isolated } from "../format.ts";
import { useFrameData } from "../frame/frame-data.ts";
import { useLocale } from "../i18n.ts";
import { whenWords } from "../when-words.ts";
import { lookHash } from "./find-route.ts";
import { useLooks } from "./use-looks.ts";

interface RowProps {
  readonly href: string;
  readonly name: string;
  readonly about: ReactNode;
  readonly end?: ReactNode;
}

function Row({ href, name, about, end }: RowProps) {
  return (
    <li className="border-t border-line first:border-t-0">
      <a href={href} className={`flex items-center gap-3 px-4 py-3 hover:bg-lit ${FOCUS}`}>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span dir="auto" className="text-body font-medium wrap-anywhere">
            {name}
          </span>
          <span className="text-small text-ink-muted">{about}</span>
        </span>
        {end === undefined ? null : (
          <span className="shrink-0 text-small text-ink-muted">{end}</span>
        )}
        <Icon icon={ChevronRight} pointing className="text-ink-muted" />
      </a>
    </li>
  );
}

function LookRow({ look }: { readonly look: ListedLook }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const { now } = useFrameData();
  const { id, name, stage, site, lookedAt, jobs } = look;
  const working = stage === "reading" || stage === "judging";
  const when = lookedAt === null ? undefined : whenWords(t, new Date(lookedAt), now, locale).when;
  const about = working ? (
    <span className="flex items-center gap-1.5">
      <Icon icon={LoaderCircle} className="animate-spin text-link motion-reduce:animate-none" />
      {t("findJobs.atWork")}
    </span>
  ) : site === null || when === undefined ? (
    t("findJobs.notYet")
  ) : (
    t("findJobs.looked", { site: isolated(site), when })
  );
  return (
    <Row
      href={lookHash(id)}
      name={name}
      about={about}
      end={jobs === 0 ? undefined : t("findJobs.jobs", { count: jobs, n: count(jobs, locale) })}
    />
  );
}

/** The way to the employers the person follows, whose new jobs stand on a page of their own. */
function EmployersRow() {
  const { t } = useTranslation();
  const locale = useLocale();
  const { followed } = useFollowed();
  const many = followed !== undefined && "employers" in followed ? followed.employers.length : 0;
  return (
    <Row
      href={`#${EMPLOYERS_ROUTE}`}
      name={t("employers.title")}
      about={
        many === 0
          ? t("findJobs.noEmployers")
          : t("findJobs.employers", { count: many, n: count(many, locale) })
      }
    />
  );
}

export function SavedLooks() {
  const { t } = useTranslation();
  const { now, again } = useLooks();
  const looks = now !== undefined && "value" in now ? now.value : [];
  return (
    <section aria-labelledby="find-searches" className="flex flex-col gap-3">
      <h2 id="find-searches" className="text-heading font-medium">
        {t("findJobs.searches")}
      </h2>
      {now !== undefined && "failed" in now ? (
        <div role="alert" className="flex flex-wrap items-center gap-3">
          <p className="text-body text-danger">{t("findJobs.searchesFailed")}</p>
          <Button size="small" icon={RotateCcw} onClick={again}>
            {t("findJobs.tryAgain")}
          </Button>
        </div>
      ) : null}
      <ul className="overflow-hidden rounded-card border border-line bg-raised">
        {looks.map((look) => (
          <LookRow key={look.id} look={look} />
        ))}
        <EmployersRow />
      </ul>
    </section>
  );
}
