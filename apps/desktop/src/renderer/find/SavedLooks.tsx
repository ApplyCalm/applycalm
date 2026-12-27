// The searches the person made for jobs, and the employers they follow, under the box of Find jobs.
import { Button, FOCUS, Icon } from "@applycalm/ui";
import { ChevronRight, ExternalLink, LoaderCircle, RotateCcw } from "lucide-react";
import { type ReactNode, use, useState } from "react";
import { useTranslation } from "react-i18next";
import type { ListedLook } from "../../shared/find-jobs.ts";
import { EMPLOYERS_ROUTE, useFollowed } from "../employers/use-followed.ts";
import { count, isolated } from "../format.ts";
import { useFrameData } from "../frame/frame-data.ts";
import { PageAddressContext } from "../frame/page-address.ts";
import { useLocale } from "../i18n.ts";
import { whenWords } from "../when-words.ts";
import { lookHash } from "./find-route.ts";
import { useLooks } from "./use-looks.ts";

interface RowProps {
  readonly href: string;
  readonly name: string;
  readonly about: ReactNode;
  readonly end?: ReactNode;
  /** A button of the row's own, beside the link the rest of it is. */
  readonly button?: ReactNode;
}

function Row({ href, name, about, end, button }: RowProps) {
  return (
    <li className="flex flex-wrap items-center border-t border-line first:border-t-0">
      <a
        href={href}
        className={`flex min-w-60 flex-1 items-center gap-3 px-4 py-3 hover:bg-lit ${FOCUS}`}
      >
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
      {button}
    </li>
  );
}

interface LookRowProps {
  readonly look: ListedLook;
  /** Opens the page its list was read from, beside the list. */
  readonly onOpen: (search: string) => void;
}

function LookRow({ look, onOpen }: LookRowProps) {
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
      button={
        site === null || working ? undefined : (
          <div className="px-4 py-2">
            <Button
              size="small"
              icon={ExternalLink}
              aria-label={t("findJobs.pageOf", { name: isolated(name) })}
              onClick={() => onOpen(id)}
            >
              {t("findJobs.look.page")}
            </Button>
          </div>
        )
      }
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

/** Opens the page a list was read from, and the list beside it. */
function useListPage() {
  const address = use(PageAddressContext);
  const [failed, setFailed] = useState(false);
  const open = (search: string) => {
    setFailed(false);
    const opens = async () => {
      const opened = await window.applycalm.openLookJob({ search, job: null });
      if (opened) address.go(lookHash(search));
      setFailed(!opened);
    };
    opens().catch((error: unknown) => {
      window.reportError(error);
      setFailed(true);
    });
  };
  return { failed, open };
}

export function SavedLooks() {
  const { t } = useTranslation();
  const { now, again } = useLooks();
  const { failed, open } = useListPage();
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
      {failed ? (
        <p role="alert" className="text-body text-danger">
          {t("findJobs.look.openFailed")}
        </p>
      ) : null}
      <ul className="overflow-hidden rounded-card border border-line bg-raised">
        {looks.map((look) => (
          <LookRow key={look.id} look={look} onOpen={open} />
        ))}
        <EmployersRow />
      </ul>
    </section>
  );
}
