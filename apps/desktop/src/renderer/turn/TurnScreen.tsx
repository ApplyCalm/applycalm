// Your turn (DESIGN.md): everything that waits for the person, over all applications, on one page and
// by kind. After one is done the next of its kind comes, and after the last the next kind.
import { IconButton, PageHeader } from "@applycalm/ui";
import type { TFunction } from "i18next";
import { X } from "lucide-react";
import { type ReactNode, use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { atWorkNow } from "../applications/live-record.ts";
import { count } from "../format.ts";
import { AppFrame } from "../frame/AppFrame.tsx";
import { useFrameData } from "../frame/frame-data.ts";
import { PageAddressContext } from "../frame/page-address.ts";
import { useWaitingNow } from "../frame/use-waiting-now.ts";
import { type TurnKind, waitingBySection, type WaitingJob } from "../frame/waiting-now.ts";
import { useLocale } from "../i18n.ts";
import { ReadFailed } from "../ReadFailed.tsx";
import type { SettingsState } from "../use-settings.ts";
import { AgentPane } from "../workspace/AgentPane.tsx";
import { LiveBrowserPane } from "../workspace/LiveBrowser.tsx";
import { Addresses, useTicks } from "./Addresses.tsx";
import { untilRead } from "./address-ticks.ts";
import { AnswerSaid } from "./AnswerSaid.tsx";
import { NothingWaits } from "./NothingWaits.tsx";
import { OneByOne } from "./OneByOne.tsx";
import { OtherSteps } from "./OtherSteps.tsx";
import { TurnTabs } from "./TurnTabs.tsx";
import { placeShown, type TurnPlace, turnRoute } from "./turn-route.ts";
import { type SiteAnswers, useSiteAnswers } from "./use-site-answers.ts";

function headWords(t: TFunction, kind: TurnKind): { readonly head: string; readonly hint: string } {
  const words = {
    addresses: { head: t("turn.heads.addresses"), hint: t("turn.hints.addresses") },
    changes: { head: t("turn.heads.changes"), hint: t("turn.hints.changes") },
    questions: { head: t("turn.heads.questions"), hint: t("turn.hints.questions") },
    ready: { head: t("turn.heads.ready"), hint: t("turn.hints.ready") },
    rest: { head: t("turn.heads.rest"), hint: t("turn.hints.rest") },
  };
  return words[kind];
}

/**
 * The place on show. It stays until it is empty, so what comes to wait in an earlier one never
 * takes the page from under the person.
 */
function usePlace(asked: TurnKind | undefined, waiting: readonly WaitingJob[]) {
  const [now, setNow] = useState({ asked, shown: asked });
  const from = now.asked === asked ? now.shown : asked;
  const shown = placeShown(from, waiting);
  // With nothing left it keeps the last place, from where the next kind follows.
  const kept = shown ?? from;
  if (now.asked !== asked || now.shown !== kept) setNow({ asked, shown: kept });
  return { shown, pick: (kind: TurnKind) => setNow({ asked, shown: kind }) };
}

/** A heading that takes the focus when what the person pressed left the page with its answer. */
function useHeading(what: string) {
  const heading = useRef<HTMLHeadingElement>(null);
  const before = useRef(what);
  useEffect(() => {
    if (before.current === what) return;
    before.current = what;
    if (document.activeElement === document.body) heading.current?.focus({ preventScroll: true });
  }, [what]);
  return (words: string): ReactNode => (
    <h2 ref={heading} tabIndex={-1} className="text-heading font-medium text-pretty outline-none">
      {words}
    </h2>
  );
}

/** How many wait, and whether the agent has something else to go on with. */
function HowMany({ many }: { readonly many: number }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const { line, workingOn } = useFrameData();
  const goesOn =
    atWorkNow(line, workingOn) !== undefined ||
    line?.entries.some(({ why }) => why !== "restart") === true;
  const waits = t("turn.waits", { count: many, n: count(many, locale) });
  return (
    <p className="text-body text-pretty">
      {waits} {goesOn ? t("turn.goesOn") : null}
    </p>
  );
}

interface BodyProps {
  readonly place: TurnPlace;
  readonly waiting: readonly WaitingJob[];
  readonly answers: SiteAnswers;
  readonly ticking: ReturnType<typeof useTicks>;
  readonly open: (row: WaitingJob) => Promise<boolean>;
  readonly state: SettingsState;
}

function Body({ place, waiting, answers, ticking, open, state }: BodyProps) {
  const { t } = useTranslation();
  const { shown, pick } = usePlace(place.kind, waiting);
  const sections = useMemo(() => waitingBySection(waiting), [waiting]);
  const rows = sections.find(({ kind }) => kind === shown)?.rows ?? [];
  const heading = useHeading(`${shown ?? ""} ${rows.map(({ id }) => id).join(" ")}`);
  const said = <AnswerSaid said={answers.said} dismiss={answers.dismiss} />;
  if (shown === undefined)
    return (
      <>
        {said}
        <NothingWaits heading={heading} />
      </>
    );
  const words = headWords(t, shown);
  const common = { rows, open, state };
  return (
    <>
      <HowMany many={waiting.length} />
      <TurnTabs sections={sections} shown={shown} onPick={pick} />
      {said}
      <div>
        {heading(words.head)}
        <p className="mt-1 text-body text-pretty text-ink-muted">{words.hint}</p>
      </div>
      {shown === "addresses" ? (
        <Addresses {...common} answers={answers} ticking={ticking} />
      ) : shown === "rest" ? (
        <OtherSteps rows={rows} />
      ) : (
        <OneByOne key={shown} {...common} kind={shown} asked={place.id} />
      )}
    </>
  );
}

/** Opens an address's page beside the list. The main process opens it once the page is there. */
function useOpenAddress() {
  const address = use(PageAddressContext);
  return useCallback(
    async ({ id, asked }: WaitingJob) => {
      if (asked === undefined) return false;
      address.go(`#${turnRoute("addresses", id)}`);
      const { domain, at } = asked;
      return window.applycalm.openAskedSite({ application: id, domain, asked: at });
    },
    [address],
  );
}

/** Closes the page of an address that asks no more, as its application goes on without it. */
function useCloseAnswered(beside: string | undefined, waiting: readonly WaitingJob[] | undefined) {
  const address = use(PageAddressContext);
  const gone =
    beside !== undefined &&
    waiting !== undefined &&
    !waiting.some(({ id, asked }) => id === beside && asked !== undefined);
  useEffect(() => {
    if (gone) address.go(`#${turnRoute("addresses")}`);
  }, [gone, address]);
}

interface TurnScreenProps {
  readonly route: string;
  readonly place: TurnPlace;
  readonly state: SettingsState;
}

export function TurnScreen({ route, place, state }: TurnScreenProps) {
  const { t } = useTranslation();
  const { base, listFailed, readAgain } = useFrameData();
  const address = use(PageAddressContext);
  const listed = useWaitingNow();
  const answers = useSiteAnswers();
  const ticking = useTicks();
  const open = useOpenAddress();
  const { kept } = answers;
  const waiting = useMemo(() => listed && untilRead(listed, kept), [listed, kept]);
  const beside = place.kind === "addresses" ? place.id : undefined;
  useCloseAnswered(beside, waiting);
  const parent = { name: t("frame.applications"), href: `${base}applications` };
  const page = (
    <>
      <PageHeader title={t("turn.title")} parent={parent}>
        {beside === undefined ? null : (
          <IconButton
            icon={X}
            name={t("turn.closePage")}
            onClick={() => address.go(`#${turnRoute("addresses")}`)}
          />
        )}
      </PageHeader>
      <div data-part="your-turn" className="relative min-h-0 flex-1 page-scroll overflow-y-auto">
        <div className={`flex flex-col gap-4 ${beside ? "p-4" : "mx-auto max-w-4xl px-6 py-6"}`}>
          {listFailed === true && readAgain !== undefined ? (
            <ReadFailed words={t("applications.readFailed")} again={readAgain} />
          ) : waiting === undefined ? null : (
            <Body {...{ place, waiting, answers, ticking, open, state }} />
          )}
        </div>
      </div>
    </>
  );
  return (
    <AppFrame screen={route} current="applications" state={state}>
      {beside === undefined ? (
        <div className="flex min-w-0 flex-1 flex-col">{page}</div>
      ) : (
        <>
          <AgentPane>{page}</AgentPane>
          <LiveBrowserPane settings={state.settings} />
        </>
      )}
    </AppFrame>
  );
}
