// The X of the first tab (shared/page-close.ts): what keeps its page open, the question before a
// started form goes, and what the pane says when the page stays.
import { type RefObject, useCallback, useEffect, useState } from "react";
import type { TabState } from "../../shared/browser.ts";
import type { PageClosed, PageKept } from "../../shared/page-close.ts";
import { latestReads } from "../latest.ts";
import { tabWithPage } from "./tab-with-page.ts";

export type NotClosed = Exclude<PageClosed, "closed" | "asks"> | "failed";

/** Something said of the tab `tab`, which another application's tab in its place says nothing of. */
interface Of<A> {
  readonly tab: number;
  readonly said: A;
}

const said = <A>(of: Of<A> | undefined, tab: number | undefined): A | undefined =>
  of !== undefined && of.tab === tab ? of.said : undefined;

export interface PageClosing {
  /** Whether the first tab has a page to close. */
  readonly hasPage: boolean;
  readonly kept: PageKept | undefined;
  /** Whether the pane asks before a started form goes. */
  readonly asks: boolean;
  readonly trouble: NotClosed | undefined;
  readonly close: () => void;
  readonly answer: (yes: boolean) => void;
  readonly dismiss: () => void;
}

/** What keeps the page of the first tab `tab` open, read again at each change of a job. */
function useKept(tab: number | undefined): PageKept | undefined {
  const [kept, setKept] = useState<Of<PageKept | null>>();
  useEffect(() => {
    if (tab === undefined) return undefined;
    const reads = latestReads<PageKept | null>((now) => setKept({ tab, said: now }));
    // The main process asks again at the press, so one not read leaves the X on.
    const read = () =>
      void reads.read(() => window.applycalm.getPageKept(tab)).catch(console.error);
    read();
    const stop = window.applycalm.onJobChanged(read);
    return () => {
      reads.stop();
      stop();
    };
  }, [tab]);
  return said(kept, tab) ?? undefined;
}

/** Whether the first tab of `state` has a page, also one that failed or is on its way. */
const firstHasPage = (state: TabState | undefined): boolean =>
  state !== undefined &&
  ((state.tabs[0]?.address ?? "") !== "" ||
    (state.shown === 0 && tabWithPage(state) !== undefined));

/** The close of the first tab's page in `state`, whose browser is `pane`. */
export function usePageClosing(
  state: TabState | undefined,
  pane: RefObject<HTMLElement | null>,
): PageClosing {
  const tab = state?.tabs[0]?.id;
  const kept = useKept(tab);
  const [asked, setAsked] = useState<Of<true>>();
  const [trouble, setTrouble] = useState<Of<NotClosed>>();
  const press = useCallback(
    async (at: number, sure: boolean) => {
      setTrouble(undefined);
      try {
        const closed = await window.applycalm.closePage({ tab: at, sure });
        if (closed === "asks") setAsked({ tab: at, said: true });
        // The X that had the focus goes with the page, and the next step is another address.
        else if (closed === "closed") pane.current?.querySelector("input")?.focus();
        else setTrouble({ tab: at, said: closed });
      } catch (error) {
        console.error(error);
        setTrouble({ tab: at, said: "failed" });
      }
    },
    [pane],
  );
  return {
    hasPage: firstHasPage(state),
    kept,
    asks: said(asked, tab) === true,
    trouble: said(trouble, tab),
    close: () => {
      if (tab !== undefined) void press(tab, false);
    },
    answer: (yes) => {
      setAsked(undefined);
      if (yes && asked !== undefined) void press(asked.tab, true);
    },
    dismiss: () => setTrouble(undefined),
  };
}
