// The "Open in ApplyCalm" links: each goes into the box of a new application by itself when that
// takes nothing from the person, or waits in a notice above every pane (ARCHITECTURE §9).
import { useEffect } from "react";
import type { JobLink } from "../../shared/job-link.ts";
import { popupOpen } from "../shortcuts.ts";
import { arrivedLink, draftInBox, fillBox, moveFor, NEW_BOX } from "../workspace/arrived-link.ts";
import { boxes } from "../workspace/box-draft.ts";
import { COMPOSER_FIELD } from "../workspace/composer-send.ts";
import { useKept } from "../workspace/kept.ts";
import { isNewWorkspaceHash } from "../workspace/new-start.ts";

/** A link the page keeps for the person, and what they can do with it. */
export interface WaitingLink {
  readonly link: JobLink;
  /** The page the person is on, or the one Settings opened over. */
  readonly route: string;
  readonly draft: boolean;
  /** Puts the address in the box in place of its words, and shows the box. */
  readonly open: (address: string) => void;
  readonly dismiss: () => void;
}

const boxField = () => document.getElementById(COMPOSER_FIELD);

function showBox(): void {
  if (!isNewWorkspaceHash(location.hash)) location.hash = "#workspace/new";
}

/** Moves the address that waits as far as it goes without the person. */
function moveOn(route: string, came: boolean): void {
  const link = arrivedLink.get(NEW_BOX);
  if (link?.kind !== "address") return;
  const { address } = link;
  // The person pressed the bookmark again, or already pasted the same link.
  const same = boxes.get(NEW_BOX).text.trim() === address;
  const draft = !same && draftInBox();
  const move = moveFor({ route, popup: popupOpen(), draft, came });
  if (move === "wait") return;
  fillBox(address);
  // The person may still be typing in the browser the link came from as this window comes to the
  // front. An Enter meant for that page must not send a link they have not read.
  boxField()?.blur();
  if (move === "open") showBox();
}

function openByPress(address: string): void {
  fillBox(address);
  showBox();
  boxField()?.focus();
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
  useEffect(() => {
    const take = async () => {
      const came = await window.applycalm.takeJobLink();
      if (came === undefined) return;
      arrivedLink.change(NEW_BOX, () => came);
      moveOn(location.hash.slice(1), true);
    };
    // One may have come before the page: the link itself can start the app.
    void take();
    return window.applycalm.onJobLink(() => void take());
  }, []);
  useEffect(() => {
    if (!covered) moveOn(route, false);
  }, [route, covered]);
  return link && { link, route, draft: draftInBox(), open: openByPress, dismiss };
}
