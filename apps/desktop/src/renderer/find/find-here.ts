// The press on Find jobs here and what came of it, for every browser of the app.
import { createContext, use, useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { LookHere, LookRefused, LookStarted } from "../../shared/find-jobs.ts";
import type { ShownAgent } from "../../shared/shown-agent.ts";
import { PageAddressContext } from "../frame/page-address.ts";
import { useLanguage, useLocale } from "../i18n.ts";
import { lookHash, lookInRoute, NEW_LOOK } from "./find-route.ts";
import { type Tongue, wishesOf } from "./wishes.ts";

export type Refusal =
  | { readonly kind: "refused"; readonly why: LookRefused }
  | { readonly kind: "busy"; readonly search: string }
  | { readonly kind: "failed" };

export interface FindHere {
  /** Reads the page on show into the open search, or into a new one. */
  readonly press: () => void;
  /** Reads the next jobs of the page the open search was read from. */
  readonly more: () => void;
  readonly pressing: boolean;
  readonly refusal: Refusal | undefined;
  readonly dismiss: () => void;
}

/** Undefined where no page of the app can be read, as on a preview of the design. */
export const FindHereContext = createContext<FindHere | undefined>(undefined);

/** What a press asks for on the page at `route`. A new search starts with the profile's wishes. */
async function askOf(route: string, tongue: Tongue): Promise<LookHere> {
  const open = lookInRoute(route);
  if (open !== undefined)
    return { search: open === NEW_LOOK ? null : open, wishes: [], agreed: null, more: false };
  const { preferences } = await window.applycalm.getProfile();
  return { search: null, wishes: wishesOf(preferences, tongue), agreed: null, more: false };
}

/**
 * Whether the person sees what came of a press, on the `route` of the app and the `page` of the
 * browser they pressed on. A page that moved on by itself still says that it could not be read.
 */
export function shownHere(
  result: Refusal | Extract<LookStarted, { readonly kind: "ask" }>,
  stays: { readonly route: boolean; readonly page: boolean },
): boolean {
  const moved = result.kind === "refused" && result.why === "unreadable";
  return stays.route && (stays.page || moved);
}

/** Calls `left` once the person goes to another page, of the app or in the browser. */
function useLeaves(left: () => void) {
  useEffect(() => {
    let open: string | undefined;
    const stop = window.applycalm.onTabState((state) => {
      const address = state?.address;
      if (open !== undefined && address !== open) left();
      open = address;
    });
    addEventListener("hashchange", left);
    return () => {
      stop();
      removeEventListener("hashchange", left);
    };
  }, [left]);
}

type Asked = { readonly ask: LookHere; readonly site: string; readonly from: string };

/** The one press at work, the site it asks a yes for, and why it read nothing. */
function usePressing() {
  const address = use(PageAddressContext);
  const [pressing, setPressing] = useState(false);
  const [asked, setAsked] = useState<Asked>();
  const [refusal, setRefusal] = useState<Refusal>();
  const inFlight = useRef(false);
  /** How often the person left a page. */
  const lefts = useRef(0);
  const clear = useCallback(() => {
    setRefusal(undefined);
    setAsked(undefined);
  }, []);
  useLeaves(
    useCallback(() => {
      lefts.current += 1;
      clear();
    }, [clear]),
  );
  const run = useCallback(
    async (from: string, asks: () => Promise<LookHere>) => {
      if (inFlight.current) return;
      inFlight.current = true;
      setPressing(true);
      clear();
      const before = lefts.current;
      // The person may have gone to another page while this one was read.
      const stays = () => ({
        route: address.current() === from,
        page: lefts.current === before,
      });
      const refuses = (why: Refusal) => {
        if (shownHere(why, stays())) setRefusal(why);
      };
      try {
        const ask = await asks();
        const result = await window.applycalm.lookHere(ask);
        if (result.kind === "looking") {
          if (stays().route) address.go(lookHash(result.search));
        } else if (result.kind !== "ask") refuses(result);
        else if (shownHere(result, stays())) setAsked({ ask, site: result.site, from });
      } catch (error) {
        window.reportError(error);
        refuses({ kind: "failed" });
      } finally {
        inFlight.current = false;
        setPressing(false);
      }
    },
    [address, clear],
  );
  return { pressing, asked, refusal, clear, run };
}

/** The press on Find jobs here, with the card of a site it asks a yes for. */
export function useFindHere() {
  const { t } = useTranslation();
  const language = useLanguage();
  const locale = useLocale();
  const address = use(PageAddressContext);
  const { pressing, asked, refusal, clear, run } = usePressing();
  const press = useCallback(() => {
    const from = address.current();
    void run(from, () => askOf(from, { t, language, locale }));
  }, [address, run, t, language, locale]);
  const more = useCallback(() => {
    const from = address.current();
    const next = async () => ({ ...(await askOf(from, { t, language, locale })), more: true });
    void run(from, next);
  }, [address, run, t, language, locale]);
  const asks = asked && {
    site: asked.site,
    onYes: (to: ShownAgent) =>
      void run(asked.from, () =>
        Promise.resolve({ ...asked.ask, agreed: { site: asked.site, to } }),
      ),
    onNo: clear,
  };
  return { press, more, pressing, refusal, dismiss: clear, asks };
}
