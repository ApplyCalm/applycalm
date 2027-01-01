// The page one application of the other computer has open there, which the person watches, takes and
// uses from here. To that computer this one is a phone with its page before the person.
import type { PhoneJob } from "@applycalm/core/phone-link/job";
import type { LivePage } from "@applycalm/core/phone-side/live/live-page";
import type { PageShown } from "@applycalm/core/phone-side/live/page-shown";
import { siteHere } from "@applycalm/core/phone-side/live/site-here";
import { type HeldForm, heldOn } from "@applycalm/core/phone-side/waits";
import type { TFunction } from "i18next";
import { AppWindow, ArrowLeft, CircleCheck } from "lucide-react";
import { type ReactNode, use, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { PairedComputer } from "../../../shared/other-computer.ts";
import { CoveredContext } from "../../frame/covered.ts";
import { useFrameData } from "../../frame/frame-data.ts";
import { PageLink } from "../../workspace/PageLink.tsx";
import { underWay, useHeld } from "../held.ts";
import type { JobNow } from "../other-now.ts";
import { useOtherPage } from "../other-now.ts";
import { otherJobRoute } from "../other-route.ts";
import { nameIn } from "../other-words.ts";
import { NextThere } from "../OtherJob.tsx";
import { ConnectionSaid, Empty } from "../Reached.tsx";
import { PageBar } from "./PageBar.tsx";
import { PageLine, type SiteAsk } from "./PageLine.tsx";
import { PageOver } from "./PageOver.tsx";
import { PageStage } from "./PageStage.tsx";
import { useLine } from "./use-line.ts";

interface OtherPageProps {
  readonly application: string;
  readonly view: PairedComputer;
  readonly now: JobNow;
}

/** What the page says in the one column of the other computer's pages, in place of a picture. */
function Column({ children }: { readonly children: ReactNode }) {
  return (
    <div className="min-h-0 flex-1 page-scroll overflow-y-auto">
      <div data-part="other-computer" className="mx-auto flex max-w-3xl flex-col gap-4 px-6 py-6">
        {children}
      </div>
    </div>
  );
}

interface NoPageProps extends Pick<OtherPageProps, "application" | "view"> {
  /** The person had a page here, which can have closed as its form arrived. */
  readonly gone: boolean;
  readonly job: PhoneJob | undefined;
}

/** Why there is no page: its form arrived, it closed, or none was open yet. */
function noPageWords(t: TFunction, { view, gone, job }: Omit<NoPageProps, "application">) {
  const computer = nameIn(t, view);
  const none = { icon: AppWindow, tone: "text-ink-muted" };
  if (job?.applied === true)
    return {
      icon: CircleCheck,
      tone: "text-success",
      title: t("status.applied"),
      help: t("other.applied.now", { computer }),
    };
  return gone
    ? { ...none, title: t("other.page.gone"), help: t("other.page.goneHelp", { computer }) }
    : { ...none, title: t("browser.noPage"), help: t("other.page.noneHelp") };
}

/** The way back, and on to the next application that waits once this one does not. */
function NoPage({ application, ...props }: NoPageProps) {
  const { t } = useTranslation();
  const { view, job } = props;
  return (
    <Column>
      <Empty {...noPageWords(t, props)}>
        <PageLink
          icon={ArrowLeft}
          size="usual"
          to={otherJobRoute(application)}
          words={t("other.page.back")}
        />
      </Empty>
      {job === undefined ? null : <NextThere after={job} view={view} />}
    </Column>
  );
}

/** The form of the page before the person that waits for Send it. It takes no more text then. */
function useHeldForm(page: LivePage, job: PhoneJob | undefined, shown: PageShown) {
  const form = heldOn(job, shown.tab?.id, shown.sent);
  const held = form?.form;
  useEffect(() => {
    if (held !== undefined) page.stopsTyping();
  }, [held, page]);
  return form;
}

/** The site card's question while its page is before the person, and back to the application with
 * the answer, where the rest shows. A form that waits for Send it comes first. */
function useSiteAsk(now: JobNow, shown: PageShown, held: boolean): SiteAsk | undefined {
  const { base } = useFrameData();
  const { job, open, old } = now;
  const site = siteHere(job?.site ?? null, shown);
  if (job === undefined || site === undefined || held) return undefined;
  const { application } = job;
  const { domain, asked } = site;
  return {
    off: old || underWay(now),
    answers: (confirmed) => {
      void open.press({ name: "answerSite", input: { application, domain, asked, confirmed } });
      location.href = `${base}${otherJobRoute(application)}`;
    },
  };
}

interface LivePartProps extends Omit<OtherPageProps, "application"> {
  readonly page: LivePage;
  readonly shown: PageShown;
  /** Whether a window such as Settings covers the page, over which nothing of the page may stand. */
  readonly covered: boolean;
}

/** The page itself under its bar, with what stands over it. */
function LivePart({ view, now, page, shown, covered }: LivePartProps) {
  const { t } = useTranslation();
  const { job } = now;
  const form = useHeldForm(page, job, shown);
  const ask = useSiteAsk(now, shown, form !== undefined);
  const open = view.connection === "open";
  const closed = useHeld(!open);
  const line = useLine(page, shown, { open, held: form !== undefined, job });
  const [sends, setSends] = useState<HeldForm["form"]>();
  const { yours } = shown;
  // Whoever takes the page again reads what became of the form before they are asked about it.
  if (!yours && sends !== undefined) setSends(undefined);
  const stage = useRef<HTMLDivElement>(null);
  const control = useRef<HTMLButtonElement>(null);
  const ready = open && shown.asking === undefined;
  const second = ask !== undefined;
  return (
    <section data-part="other-live" className="flex min-h-0 min-w-0 flex-1 flex-col">
      <PageBar
        {...{ page, shown, ready, control, second }}
        held={form !== undefined}
        onTake={() => stage.current?.focus({ preventScroll: true })}
      />
      <PageLine
        {...{ view, closed, line, ask, ready }}
        onSend={form !== undefined && yours ? () => setSends(form.form) : undefined}
      />
      <PageStage
        {...{ page, shown, stage }}
        computer={nameIn(t, view)}
        onLeave={() => control.current?.focus()}
      />
      {covered ? null : (
        <PageOver
          {...{ page, shown, stage }}
          computer={nameIn(t, view)}
          // A form that takes the place of the one they asked about needs a press of its own.
          form={yours && form?.form === sends ? form : undefined}
          onForm={() => setSends(undefined)}
        />
      )}
    </section>
  );
}

export function OtherPage({ application, view, now }: OtherPageProps) {
  const covered = use(CoveredContext);
  const { page, shown } = useOtherPage(application, covered);
  const none = useHeld(shown.tabs?.length === 0);
  if (shown.drawn === undefined && view.connection !== "open")
    return (
      <Column>
        <ConnectionSaid view={view} over={false} />
      </Column>
    );
  if (none) return <NoPage {...{ application, view }} gone={shown.gone} job={now.job} />;
  return <LivePart {...{ view, now, page, shown, covered }} />;
}
