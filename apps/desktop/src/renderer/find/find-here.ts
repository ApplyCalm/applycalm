// The press on Find jobs here and what came of it, for every browser of the app.
import { createContext, use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { LookHere, LookRefused, LookStarted } from "../../shared/find-jobs.ts";
import type { LookNow } from "../../shared/searches.ts";
import type { ShownAgent, StartsWith } from "../../shared/shown-agent.ts";
import { PageAddressContext } from "../frame/page-address.ts";
import { useLanguage, useLocale } from "../i18n.ts";
import { type LatestMoves, latestMoves } from "../latest.ts";
import { lookHash, lookInRoute, NEW_LOOK } from "./find-route.ts";
import { type Tongue, wishesOf } from "./wishes.ts";

type Asks = Extract<LookStarted, { readonly kind: "ask" }>;

export type Refusal =
  | {
      readonly kind: "refused";
      readonly why: LookRefused;
      readonly again?: boolean;
      /** The followed employers the press named, if any. */
      readonly employers?: readonly string[] | undefined;
    }
  | { readonly kind: "busy"; readonly search: string }
  | { readonly kind: "failed" }
  /** The page the list was read from did not open. */
  | { readonly kind: "openFailed" };

/**
 * The followed employers a press named whose new jobs would go to another AI than the question said, or
 * undefined for any other end. That question then comes again, with the AI they go to now.
 */
export const asksAnew = (refusal: Refusal | undefined): readonly string[] | undefined =>
  refusal?.kind === "refused" && refusal.why === "agentChanged" ? refusal.employers : undefined;

/** The site a press asks a yes for, with the page on show, and what answers it. */
export interface AsksSite extends Omit<Asks, "kind"> {
  /** The search that is looked at again, whose list alone shows the card. */
  readonly search: string | undefined;
  /** Hears the AI the card named. */
  readonly onYes: (to: ShownAgent) => void;
  readonly onNo: () => void;
}

/** Whether the card of a site stands over the list of the search `id`, and not over another one. */
export const coversList = (asks: Pick<AsksSite, "search"> | undefined, id: string): boolean =>
  asks !== undefined && (asks.search === undefined || asks.search === id);

export interface FindHere {
  /** Reads the page on show into the open search, or into a new one. */
  readonly press: () => void;
  /** Reads the next jobs of the page the open search was read from. */
  readonly more: () => void;
  /** Opens the page the open search was read from. */
  readonly openList: () => void;
  /** Opens a page the web search listed for `search`, and reads it into that search. */
  readonly lookAt: (search: string, page: string) => void;
  /**
   * Looks again at every page `search` was read from, beside its list, and compares the new jobs of
   * the `followed` employers with theirs.
   */
  readonly lookAgain: (search: string, followed?: LookHere["followed"]) => void;
  readonly pressing: boolean;
  /** The listed page that opens now. */
  readonly opening?: string | undefined;
  /** The search whose page opens now to be looked at again. */
  readonly again?: string | undefined;
  readonly refusal: Refusal | undefined;
  /** Presses once more what was refused. */
  readonly retry: () => void;
  readonly dismiss: () => void;
  readonly asks: AsksSite | undefined;
  /** The AI a list goes to. */
  readonly agent: StartsWith;
}

/** Undefined where no page of the app can be read, as on a preview of the design. */
export const FindHereContext = createContext<FindHere | undefined>(undefined);

const NOTHING_YET: LookHere = {
  search: null,
  page: null,
  wishes: [],
  agreed: null,
  more: false,
  again: false,
  skip: [],
};

/** What a press asks for on the page at `route`. A new search starts with the profile's wishes. */
async function askOf(route: string, tongue: Tongue): Promise<LookHere> {
  const open = lookInRoute(route);
  if (open !== undefined) return { ...NOTHING_YET, search: open === NEW_LOOK ? null : open };
  const { preferences } = await window.applycalm.getProfile();
  return { ...NOTHING_YET, wishes: wishesOf(preferences, tongue) };
}

/** What still holds as an answer to a press comes. */
interface Stays {
  readonly route: boolean;
  readonly page: boolean;
  /** Whether the press was the yes to a site's card. */
  readonly agreed?: boolean;
}

/** What a page says of itself after it moved on, as after a yes it may lead to a sign-in. */
const ownMove = ({ agreed }: Stays): readonly LookRefused[] =>
  agreed ? ["unreadable", "signIn", "private", "keptOff"] : ["unreadable"];

/**
 * Whether the person sees what came of a press, on the `route` of the app and the `page` of the
 * browser they pressed on. A page that moved on by itself still says that it could not be read.
 */
export function shownHere(result: Refusal | Asks, stays: Stays): boolean {
  const moved = result.kind === "refused" && ownMove(stays).includes(result.why);
  return stays.route && (stays.page || moved);
}

interface Pressed {
  /** Whether the browser shows a page that can be read. */
  readonly page: boolean;
  /** Whether a press is at work. */
  readonly pressing: boolean;
  /** What the look of the list beside the page does, if there is one. */
  readonly now: LookNow | undefined;
}

/** What Find jobs here does now. One look runs at a time, so the open list's own holds it. */
export function pressNow({ page, pressing, now }: Pressed) {
  if (pressing || now === "reading") return "reading";
  if (now === "searching" || now === "comparing") return now;
  return page ? "ready" : "noPage";
}

/** Calls `left` once the person goes to another page of the app, or in the `browser`. */
function useLeaves(left: (where: "app" | "browser") => void) {
  useEffect(() => {
    const inApp = () => left("app");
    let open: string | undefined;
    const stop = window.applycalm.onTabState((state) => {
      const address = state?.address;
      if (open !== undefined && address !== open) left("browser");
      open = address;
    });
    addEventListener("hashchange", inApp);
    return () => {
      stop();
      removeEventListener("hashchange", inApp);
    };
  }, [left]);
}

const leftPage = (now: Refusal | undefined): boolean =>
  now?.kind === "refused" && now.why === "away";

interface Asked {
  readonly ask: LookHere;
  readonly about: Omit<Asks, "kind">;
  readonly from: string;
}

/** Whether the listed page `asked` is about is still on show, as its site may change its address. */
async function stillThere({ ask: { search, page } }: Asked): Promise<boolean> {
  if (search === null || page === null) return false;
  try {
    return await window.applycalm.holdsLookPage({ search, page });
  } catch (error) {
    window.reportError(error);
    return false;
  }
}

/** The card a site gets, which goes once the browser shows another page than the one it is about. */
function useCard() {
  const [asked, setAsked] = useState<Asked>();
  const now = useRef<Asked>(undefined);
  const setCard = useCallback((next: Asked | undefined) => {
    now.current = next;
    setAsked(next);
  }, []);
  const leaves = useCallback(async () => {
    const card = now.current;
    if (card === undefined || (await stillThere(card))) return;
    // Another card may stand there by now.
    if (now.current === card) setCard(undefined);
  }, [setCard]);
  // The card of a look again waits at its list, which the start page says.
  const leavesApp = useCallback(() => {
    if (now.current?.ask.again !== true) setCard(undefined);
  }, [setCard]);
  return { asked, setCard, leaves, leavesApp };
}

/** Opens the page the open list was read from. */
function useOpensList(clear: () => void, moves: LatestMoves, refuses: (why: Refusal) => void) {
  const address = use(PageAddressContext);
  return useCallback(() => {
    const from = address.current();
    const search = lookInRoute(from);
    clear();
    if (search === undefined || search === NEW_LOOK) return;
    const leads = moves.begin();
    const says = (opened: boolean) => {
      if (!opened && leads()) refuses({ kind: "openFailed" });
    };
    window.applycalm
      .openLookJob({ search, job: null, place: null })
      .then(says, (error: unknown) => {
        window.reportError(error);
        says(false);
      });
  }, [address, clear, moves, refuses]);
}

/** What a press opens by itself: a listed page, or each page of a search looked at again. */
interface Opens {
  readonly opening?: string | undefined;
  readonly again?: string | undefined;
}

/** A press as it was made, with what it asks for. */
interface Press extends Opens {
  readonly pressing: boolean;
  readonly asks?: () => Promise<LookHere>;
}

/** Why a press read nothing, with whether it was one on Look again, and what it asked for. */
const refusedBy = (why: Refusal, { again }: Opens, { followed }: LookHere): Refusal =>
  why.kind === "refused"
    ? { ...why, again: again !== undefined, employers: followed?.employers }
    : why;

/** Why a press read nothing, and what takes that and the card of a site away. */
function useRefusal(setCard: (next: undefined) => void) {
  const [refusal, setRefusal] = useState<Refusal>();
  // Of the pages the person opens beside a press, only the last one still says that it stayed shut.
  const [moves] = useState(latestMoves);
  const clear = useCallback(() => {
    moves.shown();
    setRefusal(undefined);
    setCard(undefined);
  }, [moves, setCard]);
  return { refusal, setRefusal, moves, clear };
}

/** The one press at work, the site it asks a yes for, and why it read nothing. */
function usePressing() {
  const address = use(PageAddressContext);
  /** The last press, with what it opens. */
  const [last, setLast] = useState<Press>({ pressing: false });
  const { asked, setCard, leaves, leavesApp } = useCard();
  const { refusal, setRefusal, moves, clear } = useRefusal(setCard);
  const inFlight = useRef(false);
  /** How often the person left a page. */
  const lefts = useRef(0);
  useLeaves(
    useCallback(
      (where) => {
        lefts.current += 1;
        if (where === "browser") void leaves();
        else {
          moves.shown();
          leavesApp();
        }
        // That they left the page is what it says, so it stands while the next one comes.
        setRefusal((now) => (where === "browser" && leftPage(now) ? now : undefined));
      },
      [leaves, leavesApp, moves, setRefusal],
    ),
  );
  const run = useCallback(
    async (from: string, asks: () => Promise<LookHere>, opens: Opens = {}) => {
      if (inFlight.current) return;
      inFlight.current = true;
      setLast({ ...opens, asks, pressing: true });
      clear();
      const before = lefts.current;
      // The person may have gone to another page while this one was read.
      const stays = () => ({
        route: address.current() === from,
        // The app moves the browser itself to a listed page, and tells when the person left it.
        page: opens.opening !== undefined || opens.again !== undefined || lefts.current === before,
      });
      let agreed = false;
      const refuses = (why: Refusal) => {
        if (shownHere(why, { ...stays(), agreed })) setRefusal(why);
      };
      try {
        const ask = await asks();
        agreed = ask.agreed !== null;
        const result = await window.applycalm.lookHere(ask);
        if (result.kind === "looking") {
          if (stays().route) address.go(lookHash(result.search));
        } else if (result.kind !== "ask") refuses(refusedBy(result, opens, ask));
        else if (opens.again !== undefined || shownHere(result, stays()))
          setCard({ ask: { ...ask, page: result.page }, about: result, from });
      } catch (error) {
        window.reportError(error);
        refuses({ kind: "failed" });
      } finally {
        inFlight.current = false;
        setLast({ ...opens, asks, pressing: false });
      }
    },
    [address, clear, setCard, setRefusal],
  );
  const openList = useOpensList(clear, moves, setRefusal);
  return { last, asked, refusal, clear, run, openList };
}

type Pressing = ReturnType<typeof usePressing>;

/** The card of the site a press waits at, with what its two answers do. */
function useAsks({ asked, run, clear }: Pick<Pressing, "asked" | "run" | "clear">) {
  return useMemo((): AsksSite | undefined => {
    if (asked === undefined) return undefined;
    const { ask, about, from } = asked;
    const { page, search, skip } = ask;
    const opens = ask.again ? { again: search ?? undefined } : { opening: page ?? undefined };
    const yes = (to: ShownAgent) => Promise.resolve({ ...ask, agreed: { site: about.site, to } });
    // The other pages of a look again are looked at all the same.
    const others = { ...ask, page: null, skip: [...skip, ...(page === null ? [] : [page])] };
    return {
      ...about,
      search: opens.again,
      onYes: (to) => void run(from, () => yes(to), opens),
      onNo: () => {
        if (ask.again) void run(from, () => Promise.resolve(others), opens);
        else clear();
      },
    };
  }, [asked, run, clear]);
}

/** The press on Find jobs here, with the card of a site it asks a yes for. */
export function useFindHere() {
  const { t } = useTranslation();
  const language = useLanguage();
  const locale = useLocale();
  const address = use(PageAddressContext);
  const { last, asked, refusal, clear, run, openList } = usePressing();
  const press = useCallback(() => {
    const from = address.current();
    void run(from, () => askOf(from, { t, language, locale }));
  }, [address, run, t, language, locale]);
  const more = useCallback(() => {
    const from = address.current();
    const next = async () => ({ ...(await askOf(from, { t, language, locale })), more: true });
    void run(from, next);
  }, [address, run, t, language, locale]);
  const lookAt = useCallback(
    (search: string, page: string) => {
      const ask = { ...NOTHING_YET, search, page };
      void run(address.current(), () => Promise.resolve(ask), { opening: page });
    },
    [address, run],
  );
  const lookAgain = useCallback(
    (search: string, followed?: LookHere["followed"]) => {
      // From the start page its list opens first.
      if (address.current() !== lookHash(search)) address.go(lookHash(search));
      const ask = { ...NOTHING_YET, search, again: true, ...(followed && { followed }) };
      void run(address.current(), () => Promise.resolve(ask), { again: search });
    },
    [address, run],
  );
  const retry = useCallback(() => {
    if (refusal?.kind === "openFailed") {
      openList();
      return;
    }
    const { asks: asksFor, opening, again } = last;
    if (asksFor === undefined) return;
    // The page they pressed for, and never the one on show in its place. A yes was for one card.
    const same = async () => ({ ...(await asksFor()), agreed: null });
    void run(address.current(), same, { opening, again });
  }, [address, last, run, refusal, openList]);
  const asks = useAsks({ asked, run, clear });
  const dismiss = clear;
  const { pressing } = last;
  const [opening, again] = pressing ? [last.opening, last.again] : [];
  return {
    pressing,
    opening,
    again,
    refusal,
    asks,
    press,
    more,
    openList,
    lookAt,
    lookAgain,
    retry,
    dismiss,
  };
}
