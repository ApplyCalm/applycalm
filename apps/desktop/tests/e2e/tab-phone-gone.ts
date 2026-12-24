// What tab-host.ts runs for phone-gone.e2e.ts: a phone that leaves, or a page that moves on, while an
// input is on its way, and what the next phone finds (ARCHITECTURE §8).
import { writeFileSync } from "node:fs";
import { personHandsBack } from "@applycalm/browser-engine/presses";
import { type RemoteInput, remotePress } from "@applycalm/browser-engine/remote-press";
import type { WebContents } from "electron";
import {
  FIRST,
  inPhoneTab,
  LISTENS,
  middleOf,
  type Opening,
  otherSitesFrame,
  pictured,
  type PhoneTab,
  placeInPage,
  scrollsTo,
  tellFocus,
} from "./tab-phone.ts";
import { endOf, FORM } from "./tab-phone-sends.ts";
import { JOB, liveOn, type Watcher, watcherOf } from "./tab-phone-watcher.ts";
import { inPage, type Run } from "./tab-press.ts";

const LETTERS = "a".repeat(40);
const FIELD = 'document.querySelector("form:not([hidden]) input")';
const HOLDS_DRAWING =
  "new Promise((begun) => document.startViewTransition(() => new Promise((done) => { window.draws = done; begun(true); })))";

/** What `input` gets, and what the page hears of it, when the phone leaves while the page draws. */
const whileDrawing = (opening: Opening, input: RemoteInput) =>
  inPhoneTab(opening, async ({ page }) => {
    await tellFocus(page);
    await inPage(page, `${FIELD}.focus(); ${LISTENS}`);
    const made = await pictured(page);
    await inPage(page, HOLDS_DRAWING);
    let holds = true;
    // The way in asks Electron for a picture each time it waits for a drawing, the first time once it
    // has asked whether the phone holds the tab.
    const waits = Promise.withResolvers<void>();
    const takes = page.capturePage.bind(page);
    page.capturePage = (...area) => {
      holds = false;
      waits.resolve();
      return takes(...area);
    };
    const answer = remotePress(page, made, input, () => holds);
    await waits.promise;
    await inPage(page, "draws(); null");
    return [await answer, await inPage(page, "heard")];
  });

/** A form that Enter sends goes on its way when the phone leaves once the page got the key. */
const afterEnter = (opening: Opening) =>
  inPhoneTab(opening, async (tab) => {
    const { page } = tab;
    await tellFocus(page);
    await inPage(page, `${FIELD}.focus(); null`);
    const made = await pictured(page);
    let holds = true;
    page.once("before-input-event", () => (holds = false));
    return endOf(tab, () => remotePress(page, made, { kind: "key", key: "Enter" }, () => holds));
  });

/** A phone at the tab, once it has a picture and holds the tab. */
async function sits(tab: PhoneTab, live: ReturnType<typeof liveOn>["live"]): Promise<Watcher> {
  const phone = watcherOf(live, tab);
  await phone.next("picture");
  await phone.seat.takes(tab.page.id);
  return phone;
}

/** The phone leaves once the page heard the first letter of its text. */
const midText = (opening: Opening) =>
  inPhoneTab(opening, async (tab) => {
    const { page } = tab;
    const phone = await sits(tab, liveOn(tab).live);
    await phone.taps(FIELD);
    const began = inPage(
      page,
      'new Promise((done) => addEventListener("input", () => done(true), { once: true }))',
    );
    const answer = phone.makes({ type: "text", text: LETTERS });
    await began;
    phone.seat.end();
    const became = await answer;
    const length = Number(await inPage(page, `${FIELD}.value.length`));
    return { became, stopped: length > 0 && length < LETTERS.length };
  });

/** Text into the frame from another site that an earlier phone tapped, once `leaves` ended that. */
const afterTap = (
  opening: Opening,
  leaves: (tab: PhoneTab, first: Watcher) => void,
  keeps = false,
) =>
  inPhoneTab(opening, async (tab) => {
    const { page } = tab;
    const { live } = liveOn(tab);
    const first = await sits(tab, live);
    const frame = otherSitesFrame(page);
    await scrollsTo(frame, FIRST);
    const place = async () => placeInPage(page, await middleOf(frame, FIRST));
    const tapped = await first.tapsOn(place);
    const own = await first.makes({ type: "text", text: "Mira" });
    leaves(tab, first);
    live.look();
    const next = keeps ? first : watcherOf(live, tab);
    if (!keeps) await next.next("picture");
    await next.seat.takes(page.id);
    const text = await next.fresh(({ number }) =>
      next.makes({ type: "text", text: "Omar" }, number),
    );
    const value = await frame.executeJavaScript(`${FIRST}.value`);
    return { tapped, own, text, value, again: await next.tapsOn(place) };
  });

/** A tap on a tab the agent fills, from a phone that leaves before the tab is its own. */
const takesNothing = (opening: Opening) =>
  inPhoneTab(opening, async (tab) => {
    const { live, around } = liveOn(tab);
    const phone = watcherOf(live, tab);
    await phone.next("picture");
    const fill = { application: String(JOB), turnId: 3 };
    // The seat asks who drives the tab, and then the page what it shows.
    Object.defineProperty(around, "activity", {
      get: () => {
        queueMicrotask(() => phone.seat.end());
        return fill;
      },
      set: () => {},
    });
    const became = await phone.makes({ type: "tap", x: 5, y: 5 });
    return [became, around.taken];
  });

const CITY = 'document.querySelector("#city")';
/** Enter or an arrow on the list with the focus, on a picture that `moves` made an old one. */
const onList = (
  opening: Opening,
  key: "Enter" | "ArrowDown",
  moves: (page: WebContents) => Promise<unknown>,
) =>
  inPhoneTab(opening, async (tab) => {
    const { page } = tab;
    const phone = await sits(tab, liveOn(tab).live);
    await phone.taps(CITY);
    await phone.next("choices");
    const on = phone.picture().number;
    await moves(page);
    const became = await phone.makes({ type: "key", key }, on);
    // A list that opens is told of before the answer.
    return [became, phone.has("choices")];
  });

const PUSHES = 'history.pushState(null, "", "?later")';
const stays = async () => undefined;
const inDocument = (page: WebContents) => inPage(page, `${PUSHES}; null`);
/** The page is at work as the key comes, and moves on before it can say which list has the focus. */
async function later(page: WebContents): Promise<void> {
  const busy = new Promise((begun) => page.once("console-message", begun));
  void inPage(
    page,
    `console.log("busy"); { const end = Date.now() + 300; while (Date.now() < end); ${PUSHES}; } null`,
  );
  await busy;
}
const nextPage = async (page: WebContents) => {
  await page.loadURL(`${page.getURL()}?next`);
  await tellFocus(page);
  await inPage(page, `${CITY}.focus(); null`);
};

export async function phoneGoneOfTab({ page: address, result }: Run): Promise<void> {
  const open = (path: string, reader: Opening["reader"] = "later"): Opening => ({
    address: new URL(path, address).href,
    place: "never-shown",
    reader,
  });
  const form = open(`${address}#${FORM}`, "nobody");
  const lists = open("/phone-lists");
  // The agent's reader keeps the tab's debugger, or the page would hear nothing once the phone left.
  const beside = (path: string) => open(path, "agent");
  const seen = {
    drawing: {
      tap: await whileDrawing(form, { kind: "tap", x: 5, y: 5 }),
      key: await whileDrawing(form, { kind: "key", key: "Backspace" }),
      letters: await whileDrawing(form, { kind: "text", text: "Mira" }),
      atOnce: await whileDrawing(form, { kind: "text", text: `${LETTERS}bc` }),
    },
    afterEnter: await afterEnter(form),
    midText: await midText(beside(`${address}#${FORM}`)),
    nextPhone: await afterTap(open("/employer"), (_tab, first) => first.seat.end()),
    handedBack: await afterTap(open("/employer"), ({ page }) => personHandsBack(page), true),
    takesNothing: await takesNothing(beside("/phone-lists")),
    onList: {
      enter: await onList(lists, "Enter", stays),
      moved: await onList(lists, "Enter", inDocument),
      movesMeanwhile: await onList(lists, "Enter", later),
      arrow: await onList(lists, "ArrowDown", inDocument),
      otherPage: await onList(lists, "ArrowDown", nextPage),
    },
  };
  writeFileSync(result, JSON.stringify(seen));
}
