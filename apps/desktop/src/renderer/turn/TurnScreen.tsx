// Your turn (DESIGN.md): everything that waits for the person, over all applications, on one page and
// by kind. After one is done the next of its kind comes, and after the last the next kind.
import { Button, PageHeader } from "@applycalm/ui";
import type { TFunction } from "i18next";
import { X } from "lucide-react";
import {
  type ReactNode,
  type RefObject,
  use,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { count } from "../format.ts";
import { AppFrame } from "../frame/AppFrame.tsx";
import { useFrameData } from "../frame/frame-data.ts";
import { PageAddressContext } from "../frame/page-address.ts";
import { useWaitingNow } from "../frame/use-waiting-now.ts";
import { type TurnKind, waitingBySection, type WaitingJob } from "../frame/waiting-now.ts";
import { GoalLine } from "../goal/GoalLine.tsx";
import { useLocale } from "../i18n.ts";
import { ReadFailed } from "../ReadFailed.tsx";
import type { SettingsState } from "../use-settings.ts";
import { AgentPane } from "../workspace/AgentPane.tsx";
import { LiveBrowserPane } from "../workspace/LiveBrowser.tsx";
import { Addresses, useTicks } from "./Addresses.tsx";
import { untilRead } from "./address-ticks.ts";
import { AnswerSaid } from "./AnswerSaid.tsx";
import { goesOn } from "./goes-on.ts";
import { useMovedCards } from "./moved-cards.ts";
import { NothingWaits } from "./NothingWaits.tsx";
import { OneByOne } from "./OneByOne.tsx";
import { OpenedAgain } from "./opened-again.ts";
import { OtherSteps } from "./OtherSteps.tsx";
import { Questions } from "./Questions.tsx";
import { TurnTabs } from "./TurnTabs.tsx";
import {
  askOf,
  placeShown,
  shownSince,
  type Since,
  type TurnPlace,
  turnRoute,
} from "./turn-route.ts";
import { type Opens, useOpens } from "./use-opens.ts";
import { type SharedAnswers, useSharedAnswers } from "./use-shared-answers.ts";
import { type SiteAnswers, useSiteAnswers } from "./use-site-answers.ts";

function headWords(t: TFunction, kind: TurnKind, rows: readonly WaitingJob[]) {
  const many = rows.length;
  // A job board, a portal or a frame is asked about in other words, on its own card.
  const employers = rows.every(({ asked }) => asked?.kind === "site");
  const words = {
    addresses: {
      head: employers
        ? t("turn.heads.addresses", { count: many })
        : t("turn.heads.sites", { count: many }),
      hint: t("turn.hints.addresses"),
    },
    changes: { head: t("turn.heads.changes"), hint: t("turn.hints.changes") },
    questions: { head: t("turn.heads.questions"), hint: t("turn.hints.questions") },
    ready: { head: t("turn.heads.ready", { count: many }), hint: t("turn.hints.ready") },
    rest: { head: t("turn.heads.rest", { count: many }), hint: t("turn.hints.rest") },
  };
  return words[kind];
}

/**
 * The place on show. It stays until it is empty, so what comes to wait in an earlier one never
 * takes the page from under the person.
 */
function usePlace(asked: TurnKind | undefined, ask: string, waiting: readonly WaitingJob[]) {
  const [now, setNow] = useState<Since<TurnKind | undefined>>({ ask, shown: asked });
  const from = shownSince(now, ask, asked);
  const shown = placeShown(from, waiting);
  // With nothing left it keeps the last place, from where the next kind follows.
  const kept = shown ?? from;
  if (now.ask !== ask || now.shown !== kept) setNow({ ask, shown: kept });
  return { shown, pick: (kind: TurnKind) => setNow({ ask, shown: kind }) };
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
  const waits = t("turn.waits", { count: many, n: count(many, locale) });
  return (
    <p className="text-body text-pretty">
      {waits} {goesOn(line, workingOn) ? t("turn.goesOn") : null}
    </p>
  );
}

interface BodyProps {
  readonly place: TurnPlace;
  readonly waiting: readonly WaitingJob[];
  readonly answers: SiteAnswers;
  readonly shared: SharedAnswers;
  readonly ticking: ReturnType<typeof useTicks>;
  readonly opens: Opens;
  readonly state: SettingsState;
}

function Body({ place, waiting, answers, shared, ticking, opens, state }: BodyProps) {
  const { t } = useTranslation();
  const ask = askOf(place, use(OpenedAgain));
  const { shown, pick } = usePlace(place.kind, ask, waiting);
  const sections = useMemo(() => waitingBySection(waiting), [waiting]);
  const rows = sections.find(({ kind }) => kind === shown)?.rows ?? [];
  const heading = useHeading(`${shown ?? ""} ${rows.map(({ id }) => id).join(" ")}`);
  const said = <AnswerSaid said={answers.said} dismiss={answers.dismiss} shared={shared} />;
  if (shown === undefined)
    return (
      <>
        {said}
        <NothingWaits heading={heading} settings={state.settings} />
      </>
    );
  const words = headWords(t, shown, rows);
  const common = { rows, opens, state, answers };
  return (
    <>
      <div className="flex flex-col gap-1">
        <HowMany many={waiting.length} />
        <GoalLine settings={state.settings} />
      </div>
      <TurnTabs sections={sections} shown={shown} onPick={pick} />
      {said}
      <div>
        {heading(words.head)}
        <p className="mt-1 text-body text-pretty text-ink-muted">{words.hint}</p>
      </div>
      {shown === "addresses" ? (
        <Addresses {...common} ticking={ticking} place={place} />
      ) : shown === "rest" ? (
        <OtherSteps rows={rows} />
      ) : shown === "questions" ? (
        <Questions {...{ ...common, waiting, shared, ask }} asked={place.id} />
      ) : (
        <OneByOne key={shown} {...common} kind={shown} asked={place.id} ask={ask} />
      )}
    </>
  );
}

const rowIn = (list: HTMLElement | null, id: string | undefined) =>
  [...(list?.querySelectorAll<HTMLElement>("[data-application]") ?? [])].find(
    ({ dataset }) => dataset["application"] === id,
  );

/** Leads to the row of the address a notification told of, once for each press, as it is there. */
function useSeen(
  list: RefObject<HTMLElement | null>,
  { see, ask }: { readonly see: string | undefined; readonly ask: string },
) {
  const seen = useRef<string>(undefined);
  useEffect(() => {
    if (see === undefined || seen.current === ask) return;
    const row = rowIn(list.current, see);
    if (row === undefined) return;
    seen.current = ask;
    row.scrollIntoView({ block: "nearest" });
    row.focus({ preventScroll: true });
  });
}

/**
 * Keeps the address whose page opened in sight in the narrower list, and gives the keys back to its
 * button once the page closed, as the button that closed it is gone by then.
 */
function useAtAddress(list: RefObject<HTMLElement | null>, beside: string | undefined) {
  const before = useRef(beside);
  useEffect(() => {
    if (before.current === beside) return;
    const id = beside ?? before.current;
    before.current = beside;
    const row = rowIn(list.current, id);
    row?.scrollIntoView({ block: "nearest" });
    if (beside === undefined && document.activeElement === document.body)
      row?.querySelector<HTMLElement>("[data-part=open-page]")?.focus({ preventScroll: true });
  }, [list, beside]);
}

function useClosesPage() {
  const address = use(PageAddressContext);
  return useCallback(() => address.go(`#${turnRoute("addresses")}`), [address]);
}

/**
 * Closes the page of an address that asks no more, as its application goes on without it, and gives
 * what closes it for the person.
 */
function useCloseAnswered(beside: string | undefined, waiting: readonly WaitingJob[] | undefined) {
  const closes = useClosesPage();
  const gone =
    beside !== undefined &&
    waiting !== undefined &&
    !waiting.some(({ id, asked }) => id === beside && asked !== undefined);
  useEffect(() => {
    if (gone) closes();
  }, [gone, closes]);
  return closes;
}

interface TurnScreenProps {
  readonly route: string;
  readonly place: TurnPlace;
  readonly state: SettingsState;
}

export function TurnScreen({ route, place, state }: TurnScreenProps) {
  const { t } = useTranslation();
  const { base, listFailed, readAgain } = useFrameData();
  const listed = useWaitingNow();
  const ticking = useTicks();
  const answers = useSiteAnswers(ticking.drop);
  const { opens, onClickCapture } = useOpens();
  const { kept } = answers;
  const shared = useSharedAnswers(answers.tell);
  const now = useMemo(() => listed && untilRead(listed, kept), [listed, kept]);
  // While one answer goes to several forms, none of them leaves the page before the last has it.
  const waiting = shared.sending?.waiting ?? now;
  const beside = place.kind === "addresses" ? place.id : undefined;
  const closes = useCloseAnswered(beside, waiting);
  const parent = { name: t("frame.applications"), href: `${base}applications` };
  const list = useRef<HTMLDivElement>(null);
  useAtAddress(list, beside);
  useSeen(list, { see: place.see, ask: askOf(place, use(OpenedAgain)) });
  useMovedCards(list);
  const page = (
    <>
      <PageHeader title={t("turn.title")} parent={parent}>
        {beside === undefined ? null : (
          <Button size="small" icon={X} onClick={closes}>
            {t("turn.closePage")}
          </Button>
        )}
      </PageHeader>
      <div
        ref={list}
        data-part="your-turn"
        onClickCapture={onClickCapture}
        // What the page scrolls to stays clear of the answer's line at its top, and of a card's foot.
        className={`relative min-h-0 flex-1 page-scroll overflow-y-auto has-[[data-part=shared-foot]]:scroll-pb-20 ${answers.said ? "scroll-pt-36" : ""}`}
      >
        <div className={`flex flex-col gap-4 ${beside ? "p-4" : "mx-auto max-w-4xl px-6 py-6"}`}>
          {listFailed === true && readAgain !== undefined ? (
            <ReadFailed words={t("applications.readFailed")} again={readAgain} />
          ) : waiting === undefined ? null : (
            <Body {...{ place, waiting, answers, shared, ticking, opens, state }} />
          )}
        </div>
      </div>
    </>
  );
  return (
    <AppFrame screen={route} current="applications" state={state}>
      {/* The one pane for both, so the list keeps its place and the focus as a page opens beside it. */}
      <AgentPane alone={beside === undefined}>{page}</AgentPane>
      {beside === undefined ? null : (
        <LiveBrowserPane settings={state.settings} beside={beside} onLastClosed={closes} />
      )}
    </AppFrame>
  );
}
