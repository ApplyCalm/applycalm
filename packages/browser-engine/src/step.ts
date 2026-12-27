// Presses a button the guard allowed, such as Next, while what its page then sends is held
// (agent-press.ts). A change here is the owner's to read line by line (AGENTS.md, rule 28).
import { setTimeout } from "node:timers/promises";
import type { WebContents } from "electron";
import type { ElementHandle } from "playwright-core";
import { agentPressed, answerOver, pressSettled, talksBySocket } from "./agent-press.ts";
import { agentUses } from "./box-owner.ts";
import { clickSubmitter, dispatchClick } from "./click.ts";
import { waitNodeSlice, type WaitState } from "./combobox-probe.ts";
import { dropScriptOf } from "./held.ts";
import { PersonsTab } from "./owner.ts";
import { formOf } from "./pressed-form.ts";
import { reachedFrom } from "./reach.ts";

// A page that sent and asked nothing for this long after a press shows what the press did.
const SHOWN_MS = 500;
// How long a press waits at most for that, as a page may ask its site for something without end.
const MOST_SHOWN_MS = 5000;
const POLL_MS = 50;
// A press that has not ended this long after its page was stopped waits for that same request.
const FROZEN_MS = 1000;

type Working = Pick<WaitState, "ended" | "stillAtWork">;

/** Whether the person has the tab, as they do once the press made the page send its form. */
export function personsNow({ stillAtWork }: Pick<Working, "stillAtWork">): boolean {
  try {
    stillAtWork();
    return false;
  } catch (cause) {
    if (cause instanceof PersonsTab) return true;
    throw cause;
  }
}

const leaveClosed = (): void => undefined;

/**
 * Runs `press` with no file dialog of this computer able to open for it over the person's windows:
 * Playwright tells the page's own file field that nothing was chosen while it hears of one.
 */
export async function withNoDialog<A>(element: ElementHandle, press: () => Promise<A>): Promise<A> {
  const tab = (await element.ownerFrame())?.page();
  tab?.on("filechooser", leaveClosed);
  try {
    return await press();
  } finally {
    tab?.off("filechooser", leaveClosed);
  }
}

/**
 * Ends as `press` does. An old page can send with all of itself waiting for the answer, so the press
 * would last as long as the hold: what it sent is dropped then, and the person can press it again.
 * Nothing is dropped while the press `waits` for something else.
 */
export async function pressEnded<A>(
  page: WebContents,
  press: Promise<A>,
  waits: (from: number) => boolean = () => false,
): Promise<A> {
  const from = Date.now();
  const ended = press.then(
    () => true,
    () => true,
  );
  let stopped = 0;
  while (!(await Promise.race([ended, setTimeout(POLL_MS, false)]))) {
    if (pressSettled(page, Date.now())) stopped += POLL_MS;
    // A page can wait so for what it sent through another tab's scripts too.
    if (stopped <= FROZEN_MS || waits(from)) continue;
    for (const each of [page, ...reachedFrom(page)]) dropScriptOf(each, from);
  }
  return press;
}

/**
 * Presses `element` and waits for its page. A button that is not of the type "button" sends the
 * form it is in, so its press is the `browsers` own, as it hears no other. False when nothing was
 * pressed, as on a page that could say anything over a socket.
 */
export async function pressStep(
  element: ElementHandle,
  browsers: boolean,
  page: WebContents,
  state: Working,
): Promise<boolean> {
  return withNoDialog(element, async () => {
    state.stillAtWork();
    // Nothing is waited for between this look and the hold of the pages it names.
    const reached = reachedFrom(page);
    if ([page, ...reached].some(talksBySocket)) return false;
    agentUses(page);
    // Reading the form runs in the page, which can send as it is read, so the hold starts before.
    agentPressed(page, Date.now(), { form: null }, reached);
    const form = await formOf(element, browsers);
    state.stillAtWork();
    // One that came while the form was read was in no hold, and may have opened a socket.
    const now = reachedFrom(page);
    if (now.some(talksBySocket)) return false;
    agentPressed(page, Date.now(), { form }, now);
    const pressed = await pressEnded(
      page,
      browsers ? element.evaluate(clickSubmitter) : element.evaluate(dispatchClick, null),
    );
    if (!pressed) return false;
    const deadline = Date.now() + MOST_SHOWN_MS;
    while (Date.now() < deadline && !pressSettled(page, Date.now(), SHOWN_MS)) {
      if (personsNow(state)) break;
      await waitNodeSlice(POLL_MS, state.ended);
    }
    return true;
  });
}

/**
 * Waits until what `page` sends can no longer come of the agent's last press, so a page that saves
 * each field as it is filled is not held for the agent's next act.
 */
export async function pressOver(page: WebContents, state: Working): Promise<void> {
  for (;;) {
    answerOver(page, Date.now());
    if (pressSettled(page, Date.now())) return;
    state.stillAtWork();
    await waitNodeSlice(POLL_MS, state.ended);
  }
}
