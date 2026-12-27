// Pointing at a field of the page, as T3 Code's element picker (PreviewView.tsx): the button turns
// it on, each field picked joins the message being written, and Escape ends it. The main process
// outlines the field and takes the page's mouse and keys meanwhile (main/page-point.ts).
import type { PointedField } from "@applycalm/core/message-fields";
import { useCallback, useEffect, useState } from "react";
import type { PageAskToPoint, PointStep } from "../../shared/page-point.ts";
import { popupOpen } from "../shortcuts.ts";
import { boxes } from "./box-draft.ts";
import { draftField } from "./draft-field.ts";
import { withField } from "./field-draft.ts";
import { useKept } from "./kept.ts";
import { newAsk, startsPointing } from "./pointing-session.ts";
import { edits } from "./queued-edit.ts";
import { closeSide } from "./side-box.ts";

interface Points {
  /** The application whose form this is about. */
  readonly at?: string | undefined;
  /** The tab on show as it began, which the line of a trouble is about. */
  readonly tab?: number | undefined;
  /** What was asked of the main process, while the person points. */
  readonly ask?: PageAskToPoint;
  readonly over?: PointedField | undefined;
  readonly picked?: boolean;
  /** A key began it, so the row takes the focus. */
  readonly byKeys?: boolean;
  /** The main process points, so the row's buttons work. */
  readonly began?: boolean;
  /** Why it did not begin, or ended: the page is not the agent's to fill, or could not be read. */
  readonly trouble?: "notYet" | "unread";
}

const OFF: Points = {};

const linkNow = () => getComputedStyle(document.documentElement).getPropertyValue("--link").trim();

export interface Pointing extends Pick<Points, "over" | "trouble"> {
  readonly on: boolean;
  /** The row takes the focus now, as a key began the pointing. */
  readonly takesFocus: boolean;
  /** A change to a queued message holds words alone, so no field can join it. */
  readonly blocked: boolean;
  /** The fields the message names already. */
  readonly fields: readonly PointedField[];
  readonly toggle: (byKeys: boolean) => void;
  /** Ends it, or takes the line of a trouble away. */
  readonly end: () => void;
  readonly step: (by: PointStep) => void;
  readonly pick: () => void;
}

/** Escape anywhere in the app ends it. */
function useEscape(on: boolean, end: () => void) {
  useEffect(() => {
    if (!on) return undefined;
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || event.isComposing) return;
      if (popupOpen()) return;
      event.preventDefault();
      end();
    };
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, [on, end]);
}

/** The keys go to the message once it names a field, and else back to the button. */
function giveKeys(application: string, picked: boolean) {
  const field = picked ? draftField(application) : null;
  (field ?? document.querySelector<HTMLElement>("[data-part=point]"))?.focus();
}

/** Whether a field can join the message to `application` now. */
const takesFields = (application: string) =>
  boxes.get(application).sending !== true && edits.get(application) === undefined;

/** Has the main process point while `ask` stands, and keeps each field picked in the message. */
function useSession(
  ask: PageAskToPoint | undefined,
  setPoints: (next: (now: Points) => Points) => void,
  onTrouble: () => void,
) {
  useEffect(() => {
    if (ask === undefined) return undefined;
    const at = ask.application;
    let picked = false;
    // Only what the ask on show still is about may change it.
    const change = (next: (now: Points) => Points) =>
      setPoints((now) => (now.ask === ask ? next(now) : now));
    return startsPointing(window.applycalm, ask, {
      answered: (began) =>
        change((now) => (began ? { ...now, began } : { at, tab: now.tab, trouble: "notYet" })),
      over: (over) => change((now) => ({ ...now, over })),
      picked: (field) => {
        // The message may have been sent a moment before, and the next one names nothing yet.
        if (!takesFields(at)) return;
        picked = true;
        // A side chat opened meanwhile would cover the message the field joins.
        closeSide(at);
        boxes.change(at, (box) => withField(box, field));
        change((now) => ({ ...now, over: field, picked }));
      },
      ended: (why) => {
        change(({ tab }) => (why === "unread" ? { at, tab, trouble: why } : OFF));
        if (why === "person") giveKeys(at, picked);
      },
      trouble: onTrouble,
    });
  }, [ask, setPoints, onTrouble]);
}

interface Pane {
  readonly application: string | undefined;
  /** The tab on show. */
  readonly tab: number | undefined;
  /** Whether a page shows. */
  readonly placed: boolean;
}

/**
 * Pointing at the page's fields for the message to `application`. With none open there is no message
 * to name a field in, so nothing begins.
 */
export function usePointing({ application, tab, placed }: Pane, onTrouble: () => void): Pointing {
  const [points, setPoints] = useState(OFF);
  const [{ sending = false, fields }] = useKept(boxes, application ?? "");
  const [edit] = useKept(edits, application ?? "");
  const blocked = edit !== undefined;
  // The outline would be on the pictures the agent takes of the page once it has the message.
  const allowed = placed && !sending && !blocked;
  const left =
    points.at !== application ||
    (points.ask !== undefined && !allowed) ||
    (points.trouble !== undefined && points.tab !== tab);
  if (left && points !== OFF) setPoints(OFF);
  const { ask, over, trouble, picked = false, byKeys, began } = left ? OFF : points;
  const on = ask !== undefined;
  const end = useCallback(() => {
    setPoints(OFF);
    if (application !== undefined) giveKeys(application, picked);
  }, [application, picked]);
  useEscape(on, end);
  useSession(ask, setPoints, onTrouble);
  return {
    ...(over === undefined ? {} : { over }),
    ...(trouble === undefined ? {} : { trouble }),
    on,
    takesFocus: byKeys === true && began === true,
    blocked,
    fields,
    toggle: (keys) => {
      if (on) end();
      else if (application !== undefined) {
        closeSide(application);
        setPoints({ at: application, tab, ask: newAsk(application, linkNow()), byKeys: keys });
      }
    },
    end,
    step: (by) => void window.applycalm.stepPoint(by).catch(onTrouble),
    pick: () => void window.applycalm.pickPoint().catch(onTrouble),
  };
}
