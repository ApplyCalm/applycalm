// The "Open in ApplyCalm" links: each goes into the box of a new application by itself when that
// takes nothing from the person, or waits in a notice above every pane (ARCHITECTURE §9).
import { useEffect, useEffectEvent, useRef } from "react";
import { type JobLink, keepLink } from "../../shared/job-link.ts";
import { popupOpen } from "../shortcuts.ts";
import {
  arrivedLink,
  draftInBox,
  fillBox,
  moveFor,
  NEW_BOX,
  sendingFromBox,
} from "../workspace/arrived-link.ts";
import { boxes } from "../workspace/box-draft.ts";
import { COMPOSER_FIELD } from "../workspace/composer-send.ts";
import { useKept } from "../workspace/kept.ts";
import { isNewWorkspaceHash } from "../workspace/new-start.ts";

/** A link the page keeps for the person, and what they can do with it. */
export interface WaitingLink {
  readonly link: JobLink;
  /** The page the person is on, or the one Settings opened over. */
  readonly route: string;
  /** Settings is open over the page. */
  readonly covered: boolean;
  readonly draft: boolean;
  readonly sending: boolean;
  /** Puts the address in the box in place of its words, and shows the box. */
  readonly open: (address: string) => void;
  readonly dismiss: () => void;
}

const boxField = () => document.getElementById(COMPOSER_FIELD);

/**
 * Takes the focus off whatever has it. The person may still be typing in the browser the link came
 * from as this window comes to the front, and an Enter meant for that page must press nothing here.
 */
function dropFocus(): void {
  const held = document.activeElement;
  if (held instanceof HTMLElement) held.blur();
}

// The message box keeps its words, a search is nothing to save, and a picker's choice is in a field
// nobody sees.
const KEPT = `#${COMPOSER_FIELD}, [role=searchbox], [aria-hidden=true], [type=hidden], [type=checkbox], [type=radio]`;

/** Whether a field on screen holds words that are lost as the page goes. */
const wordsTyped = (): boolean =>
  [...document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea")].some(
    (field) => !field.matches(KEPT) && field.value.trim() !== "",
  );

function showBox(): void {
  if (!isNewWorkspaceHash(location.hash)) location.hash = "#workspace/new";
}

/** Moves the address that waits as far as it goes without the person, who sees the page `route`. */
function moveOn(route: string, came: boolean): void {
  const link = arrivedLink.get(NEW_BOX);
  // The person has to read that another link came and was not used.
  if (link?.kind !== "address" || link.later === true) return;
  const { address } = link;
  // The person pressed the bookmark again, or already pasted the same link.
  const same = boxes.get(NEW_BOX).text.trim() === address;
  const draft = !same && draftInBox();
  // The address changes before the page does, and the page on screen may hold unsaved words.
  const busy = popupOpen() || location.hash.slice(1) !== route;
  const move = moveFor({ route, busy, typed: wordsTyped(), draft, came });
  if (move === "wait") return;
  fillBox(address);
  // No Enter may send a link the person has not read.
  boxField()?.blur();
  if (move === "open") showBox();
}

const dismiss = () => arrivedLink.change(NEW_BOX, () => undefined);

/**
 * Takes each link as it comes, and gives the one that waits for the person on the page `route`,
 * which Settings may cover.
 */
export function useJobLink(route: string, covered: boolean): WaitingLink | undefined {
  const [link] = useKept(arrivedLink, NEW_BOX);
  // Drawn again as the draft changes, so the notice says what is in the box now.
  useKept(boxes, NEW_BOX);
  const arrive = useEffectEvent((came: JobLink) => {
    dropFocus();
    arrivedLink.change(NEW_BOX, (held) => keepLink(held, came));
    moveOn(route, true);
  });
  useEffect(() => {
    const take = async () => {
      const came = await window.applycalm.takeJobLink();
      if (came !== undefined) arrive(came);
    };
    // One may have come before the page: the link itself can start the app.
    void take();
    return window.applycalm.onJobLink(() => {
      dropFocus();
      void take();
    });
  }, []);
  // The person opened the job, and the page with its box is not drawn yet.
  const opening = useRef(false);
  const open = (address: string) => {
    fillBox(address);
    opening.current = !isNewWorkspaceHash(route);
    showBox();
    if (!opening.current) boxField()?.focus();
  };
  useEffect(() => {
    if (!covered) moveOn(route, false);
    if (opening.current && isNewWorkspaceHash(route)) boxField()?.focus();
    opening.current = false;
  }, [route, covered]);
  const box = { draft: draftInBox(), sending: sendingFromBox() };
  return link && { link, route, covered, ...box, open, dismiss };
}
