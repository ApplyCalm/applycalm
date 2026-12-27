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
    return { search: open === NEW_LOOK ? null : open, wishes: [], agreed: null };
  const { preferences } = await window.applycalm.getProfile();
  return { search: null, wishes: wishesOf(preferences, tongue), agreed: null };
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
export function useFindHere() {
  const { t } = useTranslation();
  const language = useLanguage();
  const locale = useLocale();
  const address = use(PageAddressContext);
  const [pressing, setPressing] = useState(false);
  const [asked, setAsked] = useState<Asked>();
  const [refusal, setRefusal] = useState<Refusal>();
  const inFlight = useRef(false);
  const dismiss = useCallback(() => setRefusal(undefined), []);
  useLeaves(
    useCallback(() => {
      setRefusal(undefined);
      setAsked(undefined);
    }, []),
  );

  const run = useCallback(
    (from: string, asks: () => Promise<LookHere>) => {
      if (inFlight.current) return;
      inFlight.current = true;
      setPressing(true);
      setAsked(undefined);
      setRefusal(undefined);
      const answer = (ask: LookHere, result: LookStarted) => {
        // The person may have gone to another page while this one was read.
        const here = address.current() === from;
        if (result.kind === "ask") {
          if (here) setAsked({ ask, site: result.site, from });
        } else if (result.kind !== "looking") setRefusal(result);
        else if (here) address.go(lookHash(result.search));
      };
      void (async () => {
        try {
          const ask = await asks();
          answer(ask, await window.applycalm.lookHere(ask));
        } catch (error) {
          window.reportError(error);
          setRefusal({ kind: "failed" });
        } finally {
          inFlight.current = false;
          setPressing(false);
        }
      })();
    },
    [address],
  );
  const press = useCallback(() => {
    const from = address.current();
    run(from, () => askOf(from, { t, language, locale }));
  }, [address, run, t, language, locale]);
  const asks = asked && {
    site: asked.site,
    onYes: (to: ShownAgent) =>
      run(asked.from, () => Promise.resolve({ ...asked.ask, agreed: { site: asked.site, to } })),
    onNo: () => setAsked(undefined),
  };
  return { press, pressing, refusal, dismiss, asks };
}
