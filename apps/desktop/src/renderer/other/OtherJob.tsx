// One application of the other computer, as it was last read there, and what the person can do with
// it from here.
import { Button, Icon } from "@applycalm/ui";
import { splitAddress } from "@applycalm/core/phone-side/live/address";
import type { JobTabs } from "@applycalm/core/phone-side/live/tabs";
import { inPage } from "@applycalm/core/phone-side/waits";
import { needAfter } from "@applycalm/core/phone-side/next-need";
import type { PhoneJob } from "@applycalm/core/phone-link/job";
import { AppWindow, CircleAlert, Info, LoaderCircle, X } from "lucide-react";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import type { PairedComputer } from "../../shared/other-computer.ts";
import { CompanyInitial } from "../applications/CompanyInitial.tsx";
import { CARD } from "../workspace/Cards.tsx";
import { PageLink } from "../workspace/PageLink.tsx";
import { CardActionsContext } from "../workspace/card-actions.ts";
import { DraftOwnerContext } from "../workspace/kept.ts";
import { needLines } from "@applycalm/core/phone-link/need-lines";
import { underWay, useHeld } from "./held.ts";
import { JobCards } from "./JobCards.tsx";
import { useOtherActions } from "./other-actions.ts";
import { type JobNow, useOtherTabs } from "./other-now.ts";
import { OtherHistory } from "./OtherHistory.tsx";
import { otherJobRoute, otherPageRoute } from "./other-route.ts";
import { nameIn, needMark, needWord, toldWord } from "./other-words.ts";
import { OtherRow } from "./OtherRow.tsx";
import { Banner, ConnectionSaid, Empty } from "./Reached.tsx";

interface OtherJobProps {
  readonly application: string;
  readonly view: PairedComputer;
  readonly now: JobNow;
}

/** What waits in `job`, which is another text once a card left. */
const cardsOf = ({ questions, site, waits, busy, inLine, ended }: PhoneJob): string =>
  JSON.stringify([questions.map(({ number }) => number), site?.asked, waits, busy, inLine, ended]);

/** The job and its company. It takes the focus when the card the person pressed on left. */
function Head({ job }: { readonly job: PhoneJob }) {
  const { t } = useTranslation();
  const heading = useRef<HTMLHeadingElement>(null);
  const cards = cardsOf(job);
  const before = useRef(cards);
  useEffect(() => {
    if (before.current === cards) return;
    before.current = cards;
    if (document.activeElement === document.body) heading.current?.focus({ preventScroll: true });
  }, [cards]);
  const { company, role } = job;
  const name = role ?? company ?? t("start.newApplication");
  return (
    <div className="flex items-start gap-3">
      <span className="mt-1">
        <CompanyInitial company={company ?? name} />
      </span>
      <div className="min-w-0 wrap-anywhere">
        <h2 ref={heading} tabIndex={-1} className="text-title font-medium outline-none">
          <bdi>{name}</bdi>
        </h2>
        {company === null || role === null ? null : (
          <p className="text-body text-ink-muted">
            <bdi>{company}</bdi>
          </p>
        )}
      </div>
    </div>
  );
}

/** What became of the last press, or that one is on its way for longer than a moment. */
function PressSaid({ now, computer }: Pick<OtherJobProps, "now"> & { readonly computer: string }) {
  const { t } = useTranslation();
  const { told, open } = now;
  const slow = useHeld(underWay(now));
  if (slow)
    return (
      <Banner
        icon={LoaderCircle}
        tone="animate-spin text-link motion-reduce:animate-none"
        words={t("other.sending", { computer })}
      />
    );
  if (told === undefined || told === "skipped") return null;
  const failed = told === "notTaken" || told === "notArrived" || told === "lost";
  return (
    <Banner
      icon={failed ? CircleAlert : Info}
      tone={failed ? "text-attention" : "text-link"}
      words={toldWord(t, told, computer)}
    >
      <Button size="small" icon={X} onClick={open.heard}>
        {t("errors.dismiss")}
      </Button>
    </Banner>
  );
}

/** The next application there that waits for the person, once this one does not. */
export function NextThere({
  after,
  view,
}: {
  readonly after: PhoneJob;
  readonly view: PairedComputer;
}) {
  const { t } = useTranslation();
  const next = needAfter(view.waiting, after);
  if (next === undefined) return null;
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-heading font-medium">{t("other.next")}</h3>
      <ul className={CARD}>
        <OtherRow
          of={next}
          says={needLines(next).map((line) => needWord(t, line))}
          mark={needMark(next)}
          main
        />
      </ul>
    </section>
  );
}

interface OpenTabsProps extends Pick<OtherJobProps, "application"> {
  readonly tabs: JobTabs;
  readonly computer: string;
}

/** The way to the page that is open there, with the site it is on. */
function OpenTabs({ application, tabs: { tabs, onShow }, computer }: OpenTabsProps) {
  const { t } = useTranslation();
  const tab = tabs.find(({ id }) => id === onShow?.tab) ?? tabs[0];
  const { site } = splitAddress(tab?.address ?? "");
  return (
    <section className={`${CARD} flex flex-wrap items-center justify-between gap-3`}>
      <div className="flex min-w-0 items-start gap-2">
        <Icon icon={AppWindow} className="mt-1 text-ink-muted" />
        <div className="min-w-0 wrap-anywhere">
          <h3 className="text-body">{t("other.page.isOpen", { computer })}</h3>
          <p className="text-small text-ink-muted empty:hidden">
            <bdi dir="ltr">{site}</bdi>
          </p>
        </div>
      </div>
      <PageLink to={otherPageRoute(application)} words={t("other.page.open")} />
    </section>
  );
}

function NoJob({ now: { missing, open }, view }: Omit<OtherJobProps, "application">) {
  const { t } = useTranslation();
  const slow = useHeld(!missing && view.connection === "open");
  if (missing)
    return (
      <Empty
        icon={CircleAlert}
        tone="text-attention"
        title={t("other.missing")}
        help={t("other.missingHelp", { computer: nameIn(t, view) })}
      >
        <Button onClick={open.look}>{t("run.tryAgain")}</Button>
      </Empty>
    );
  if (view.connection !== "open") return <ConnectionSaid view={view} over={false} />;
  return slow ? (
    <Banner
      icon={LoaderCircle}
      tone="animate-spin text-link motion-reduce:animate-none"
      words={t("other.loading")}
    />
  ) : null;
}

export function OtherJob({ application, view, now }: OtherJobProps) {
  const { t } = useTranslation();
  const { job, open, old } = now;
  const computer = nameIn(t, view);
  const actions = useOtherActions({ application, open, computer, off: old });
  const tabs = useOtherTabs(application);
  if (job === undefined) return <NoJob now={now} view={view} />;
  const hasPage = tabs === undefined ? "unknown" : tabs.tabs.length > 0;
  const inCard = job.site !== null || inPage(job, hasPage) !== undefined;
  return (
    <>
      {/* The buttons can be far down the page, so what became of a press stays in sight. */}
      <div role="status" className="sticky top-0 z-10 flex flex-col gap-3 empty:hidden">
        <ConnectionSaid view={view} over />
        <PressSaid now={now} computer={computer} />
      </div>
      <Head job={job} />
      <CardActionsContext value={actions}>
        <DraftOwnerContext value={otherJobRoute(application)}>
          <JobCards {...{ job, now, computer, hasPage }} line={view.line} />
        </DraftOwnerContext>
      </CardActionsContext>
      {/* A card that is about the page has the button itself, and that of a site opens another one. */}
      {tabs === undefined || hasPage !== true || inCard ? null : (
        <OpenTabs {...{ application, tabs, computer }} />
      )}
      <NextThere after={job} view={view} />
      {job.history === undefined ? null : <OtherHistory past={job.history} />}
    </>
  );
}
