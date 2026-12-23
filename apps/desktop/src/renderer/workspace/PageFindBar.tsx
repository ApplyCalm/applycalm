// Find on page, as T3 Code's preview has it (PreviewFindBar.tsx, PreviewView.tsx). The page is a
// native view that lies over anything the app draws, so the bar has a row of its own above it.
import { type KeyboardEvent, useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Found } from "./find-marks.ts";
import { onMac, popupOpen } from "../shortcuts.ts";
import { FindField, NONE, useOutcome } from "./FindField.tsx";
import { answers, asksFind } from "./thread-find.ts";

export interface PageFind {
  /** Counts the asks for the bar since it opened. With none it is closed. */
  readonly asked: number;
  /** Opens the bar, or undefined while no page is on show to search. */
  readonly ask: (() => void) | undefined;
  /** Whether the shortcut was pressed in the tab's page, which then gets the keys back. */
  readonly fromPage: () => boolean;
  readonly close: () => void;
  /** Takes the find shortcut pressed in the browser pane, so the activity's find leaves it. */
  readonly onKeyDown: (event: KeyboardEvent) => void;
}

/** Find on page's state. `placed` says that a page is on show, so there is something to search. */
export function usePageFind(placed: boolean): PageFind {
  const [asked, setAsked] = useState(0);
  const origin = useRef<"page" | "app">("app");
  const more = useCallback(() => setAsked((turn) => turn + 1), []);
  const open = asked > 0;
  // A second ask from the open bar's own field selects its phrase, and changes nothing else.
  const ask = useCallback(() => {
    if (!open) origin.current = "app";
    more();
  }, [open, more]);
  const fromPage = useCallback(() => origin.current === "page", []);
  const close = useCallback(() => setAsked(0), []);
  if (!placed && asked > 0) setAsked(0);
  useEffect(
    () =>
      window.applycalm.onPageFind(({ kind }) => {
        if (kind === "closed") close();
        if (kind !== "asked") return;
        origin.current = "page";
        more();
      }),
    [more, close],
  );
  const onKeyDown = (event: KeyboardEvent): void => {
    if (!placed || popupOpen() || !asksFind(event, onMac())) return;
    event.preventDefault();
    ask();
  };
  return { asked, ask: placed ? ask : undefined, fromPage, close, onKeyDown };
}

interface PageFindBarProps {
  readonly find: PageFind;
  readonly onTrouble: () => void;
}

/** What the person asked last, until Chromium's answer to it comes. */
type Asked = Found["asked"];

/** The searches of the page on show while the bar is open, and what the newest one found. */
function usePageSearch(onTrouble: () => void) {
  const phrase = useRef("");
  const last = useRef<Asked>("nothing");
  const [outcome, keep] = useOutcome();
  // A search waits while the agent acts, and has found neither something nor nothing until then.
  const [waits, setWaits] = useState(false);
  const look = useCallback(
    (asked: Asked, forward = true) => {
      last.current = asked;
      const fresh = asked !== "step";
      window.applycalm.findOnPage({ text: phrase.current, forward, fresh }).catch(onTrouble);
    },
    [onTrouble],
  );
  useEffect(() => {
    const unheard = window.applycalm.onPageFind((event) => {
      // A count on its way as the person typed on is for the words before.
      if (event.kind !== "found" || !answers(event, phrase.current)) return;
      setWaits(false);
      keep({ at: event.at, of: event.of, asked: last.current });
      last.current = "nothing";
    });
    // The main process learns which page the bar is for before anything is typed.
    look("nothing");
    return () => {
      unheard();
      // The person went elsewhere in the app, so the keys stay there.
      window.applycalm.stopFind(false).catch(onTrouble);
    };
  }, [keep, look, onTrouble]);
  return {
    outcome,
    waits,
    onQuery: (query: string): void => {
      phrase.current = query.trim() === "" ? "" : query;
      setWaits(phrase.current !== "");
      if (phrase.current === "") keep(NONE);
      look(phrase.current === "" ? "nothing" : "phrase");
    },
    onStep: (by: 1 | -1): void => {
      if (phrase.current !== "") look("step", by > 0);
    },
  };
}

export function PageFindBar({ find, onTrouble }: PageFindBarProps) {
  const { t } = useTranslation();
  const search = usePageSearch(onTrouble);
  // The keys go back to the page when the shortcut was pressed there, and else to the toolbar.
  // The page's next key would take the tab from the agent, so it gets none it did not have.
  const close = async (): Promise<void> => {
    const back = await window.applycalm.stopFind(find.fromPage());
    find.close();
    if (!back) document.querySelector<HTMLElement>("[data-part=more]")?.focus();
  };
  const onClose = (): void => void close().catch(onTrouble);
  return (
    <div
      role="search"
      aria-label={t("browser.find")}
      data-part="page-find"
      className="shrink-0 border-b border-line px-4 py-2"
      onKeyDown={(event) => {
        if (event.key !== "Escape" || event.nativeEvent.isComposing || event.keyCode === 229)
          return;
        event.preventDefault();
        onClose();
      }}
    >
      <div className="relative flex items-center">
        <FindField
          label={t("browser.find")}
          asked={find.asked}
          {...search}
          onClose={onClose}
          fieldClass="h-10 bg-surface"
        />
      </div>
    </div>
  );
}
