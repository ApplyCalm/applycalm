// Pointing at a field of the page, as T3 Code's element picker (PreviewView.tsx): the button turns
// it on, each field picked joins the message being written, and Escape ends it. The main process
// outlines the field and takes the page's mouse and keys meanwhile (main/page-point.ts).
import type { PointedField } from "@applycalm/core/message-fields";
import { useCallback, useEffect, useRef, useState } from "react";
import type { PagePointEvent, PointStep } from "../../shared/page-point.ts";
import { popupOpen } from "../shortcuts.ts";
import { boxes } from "./box-draft.ts";
import { draftField } from "./draft-field.ts";
import { withField } from "./field-draft.ts";
import { useKept } from "./kept.ts";
import { edits } from "./queued-edit.ts";

interface Points {
  /** The application whose form the person points at, or undefined while they do not. */
  readonly at?: string | undefined;
  readonly over?: PointedField | undefined;
  /** The last field picked, until the person points at another. */
  readonly added?: PointedField | undefined;
  readonly picked?: boolean;
  /** A key began it, so the row takes the focus. */
  readonly byKeys?: boolean;
  /** Why it did not begin, or ended: the page is not the agent's to fill, or could not be read. */
  readonly trouble?: "notYet" | "unread" | undefined;
}

const OFF: Points = {};

/** What an event of the main process makes of the pointing. */
export function heard(now: Points, event: PagePointEvent): Points {
  if (event.kind === "over") return { ...now, over: event.field, added: undefined };
  if (event.kind === "picked") return { ...now, added: event.field, picked: true };
  return event.why === "unread" ? { trouble: "unread" } : OFF;
}

const accentNow = () =>
  getComputedStyle(document.documentElement).getPropertyValue("--accent").trim();

export interface Pointing extends Omit<Points, "at" | "picked"> {
  readonly on: boolean;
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

/** Escape anywhere in the app ends it, and the main process hears each end, the pane's too. */
function useEnds(on: boolean, end: () => void, onTrouble: () => void) {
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
  useEffect(() => {
    if (!on) return undefined;
    return () => void window.applycalm.stopPointing().catch(onTrouble);
  }, [on, onTrouble]);
}

/** The keys go to the message once it names a field, and else back to the button. */
function giveKeys(application: string, picked: boolean) {
  const field = picked ? draftField(application) : null;
  (field ?? document.querySelector<HTMLElement>("[data-part=point]"))?.focus();
}

/** Whether a field can join the message to `application` now. */
const takesFields = (application: string) =>
  boxes.get(application).sending !== true && edits.get(application) === undefined;

/**
 * Pointing at the page's fields for the message to `application`. `placed` says that a page shows.
 * With no application open there is no message to name a field in, so nothing begins.
 */
export function usePointing(
  application: string | undefined,
  placed: boolean,
  onTrouble: () => void,
): Pointing {
  const [points, setPoints] = useState(OFF);
  const [{ sending = false, fields }] = useKept(boxes, application ?? "");
  const [edit] = useKept(edits, application ?? "");
  const blocked = edit !== undefined;
  // The outline would be on the pictures the agent takes of the page once it has the message.
  const on = points.at !== undefined && points.at === application && placed && !sending && !blocked;
  if (points.at !== undefined && !on) setPoints(OFF);
  // Counts the presses, so one that waited for the page's reader knows whether it is the last.
  const presses = useRef(0);
  const open = useRef<string>(undefined);
  useEffect(() => {
    open.current = application;
    return () => {
      open.current = undefined;
    };
  }, [application]);
  const picked = points.picked === true;
  const end = useCallback(() => {
    presses.current += 1;
    setPoints(OFF);
    if (application !== undefined) giveKeys(application, picked);
  }, [application, picked]);
  useEnds(on, end, onTrouble);
  useEffect(
    () =>
      window.applycalm.onPagePoint((event) => {
        if (event.kind === "picked" && application !== undefined)
          boxes.change(application, (box) => withField(box, event.field));
        if (event.kind === "ended" && event.why === "person") end();
        else setPoints((now) => heard(now, event));
      }),
    [application, end],
  );
  const begin = async (byKeys: boolean) => {
    if (application === undefined) return undefined;
    presses.current += 1;
    const mine = presses.current;
    setPoints(OFF);
    const began = await window.applycalm.pointAtPage({ application, accent: accentNow() });
    if (mine !== presses.current) return undefined;
    if (!began) return setPoints({ trouble: "notYet" });
    // The person left, or sent the message, while the page's reader opened.
    if (open.current !== application || !takesFields(application))
      return window.applycalm.stopPointing();
    return setPoints((now) => ({ ...now, at: application, byKeys }));
  };
  return {
    ...points,
    on,
    blocked,
    fields,
    toggle: (byKeys) => (on ? end() : void begin(byKeys).catch(onTrouble)),
    end,
    step: (by) => void window.applycalm.stepPoint(by).catch(onTrouble),
    pick: () => void window.applycalm.pickPoint().catch(onTrouble),
  };
}
