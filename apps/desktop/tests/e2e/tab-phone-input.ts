// What tab-host.ts runs for phone-windows.e2e.ts: the phone's tap, text and key in a page, and in its
// frame from another site, for each way the app's window can be while the person is away. Each goes
// in bare, to tell what Chromium does with it, and through the engine's one way in.
import { writeFileSync } from "node:fs";
import { mayPost, personPoints } from "@applycalm/browser-engine/presses";
import type { RemoteInput } from "@applycalm/browser-engine/remote-press";
import {
  BACKSPACE,
  counts,
  debuggerKeys,
  DRAWN,
  inPhoneTab,
  keys,
  middleOf,
  otherSitesFrame,
  phones,
  type PhoneTab,
  type Place,
  placeIn,
  placeInPage,
  type Reader,
  scrollsTo,
  taps,
  tellFocus,
  types,
} from "./tab-phone.ts";
import { inPage, type Run, type Runs } from "./tab-press.ts";

// What a page hears of the person's own input, each with the field it reached.
const LISTENS = `window.heard = []; for (const type of ["mousedown", "keydown", "input"])
  addEventListener(type, (event) => event.isTrusted && heard.push([type, event.target.id || event.target.localName, event.key].filter(Boolean).join(" ")), true); null`;
const HEARD = "window.heard.splice(0)";
const FIRST = 'document.querySelector("#first_name")';
const LAST = 'document.querySelector("#last_name")';
const VALUE = `${FIRST}.value`;
const LAST_PRESSED =
  'new Promise((done) => { const look = () => heard.includes("mousedown last_name") ? done(true) : setTimeout(look, 10); look(); })';

/** What `within` heard before `fence`, a tap on its last name, which comes after all sent before. */
async function heardBefore(within: Runs, fence: () => Promise<void>): Promise<unknown> {
  await fence();
  await inPage(within, LAST_PRESSED);
  const heard = await inPage(within, HEARD);
  return Array.isArray(heard) ? heard.filter((one) => one !== "mousedown last_name") : heard;
}

/** A tap on the first name, a name with a letter too many, and Backspace, in the page itself. */
async function inPageItself(tab: PhoneTab, told: boolean) {
  const { page } = tab;
  await inPage(page, LISTENS);
  if (told) await tellFocus(page);
  const seen = await inPage(page, "document.visibilityState");
  await scrollsTo(page, FIRST);
  const first = await middleOf(page, FIRST);
  const last = await middleOf(page, LAST);
  const counted = {
    tap: await counts(page, () => taps(page, first)),
    text: await counts(page, () => types(page, "Miraa")),
    key: await counts(page, () => keys(page, "Backspace")),
  };
  // The page takes a tap in every place once it is told, so this one ends the wait for the others.
  await tellFocus(page);
  const heard = await heardBefore(page, () => taps(page, last));
  return { seen, counted, heard, value: await inPage(page, VALUE) };
}

/** Where a tap over the frame lands after a scroll, while the page is told of no focus. */
async function untoldFrame({ page, frameSession }: PhoneTab, place: Place) {
  const frame = otherSitesFrame(page);
  await scrollsTo(frame, FIRST);
  for (const each of [page, frame]) await inPage(each, LISTENS);
  if (place === "in-view") await inPage(frame, DRAWN);
  const last = await middleOf(frame, LAST);
  await taps(page, await placeInPage(page, await middleOf(frame, FIRST)));
  await tellFocus(page);
  const inFrameOnly = await heardBefore(frame, () => taps(page, last, frameSession()));
  return { frame: inFrameOnly, page: await inPage(page, HEARD) };
}

/** The same in the frame from another site, by the page's own session and by the frame's. */
async function inFrame(tab: PhoneTab) {
  const { page, frameSession } = tab;
  await tellFocus(page);
  const frame = otherSitesFrame(page);
  const session = frameSession();
  await scrollsTo(frame, FIRST);
  for (const each of [page, frame]) {
    await inPage(each, LISTENS);
    await inPage(each, DRAWN);
  }
  const first = await middleOf(frame, FIRST);
  const last = await middleOf(frame, LAST);
  const heard = () => heardBefore(frame, () => taps(page, last, session));
  const tapFirst = () => taps(page, first, session);
  const over = await placeInPage(page, first);
  const pageTap = await counts(page, () => taps(page, over));
  const byPage = { counted: pageTap, frame: await heard(), page: await inPage(page, HEARD) };
  const byFrame = { counted: await counts(page, tapFirst), frame: await heard() };
  const after = async (send: () => Promise<unknown>) => {
    await tapFirst();
    const counted = await counts(page, send);
    return { counted, frame: await heard() };
  };
  return {
    tap: { byPage, byFrame },
    text: {
      byPage: await after(() => types(page, "Mira")),
      byFrame: await after(() => types(page, "Mira", session)),
    },
    key: {
      byElectron: await after(() => keys(page, "Backspace")),
      byFrame: await after(() => debuggerKeys(page, BACKSPACE, session)),
    },
  };
}

/** The same input through the engine's one way in, which tells the page of the focus itself. */
async function byPhone({ page }: PhoneTab, framed: boolean) {
  const within: Runs = framed ? otherSitesFrame(page) : page;
  await scrollsTo(within, FIRST);
  const at = await middleOf(within, FIRST);
  const sends = async (input: RemoteInput) => {
    // Ends the press before and leaves the tab in the phone's hands, unlike Hand back.
    personPoints(page)();
    const answer = await phones(page, input);
    return { answer, counted: mayPost(page, Date.now()) };
  };
  return {
    tap: await sends({ kind: "tap", ...(framed ? await placeInPage(page, at) : at) }),
    text: await sends({ kind: "text", text: "Miraa" }),
    key: await sends({ kind: "key", key: "Backspace" }),
    value: await inPage(within, VALUE),
  };
}

/** Every case of the window's `place`, which the address names after the "#". */
export async function phoneInputOfTab({ page: address, result }: Run): Promise<void> {
  const place = placeIn(address);
  const at = (path: string, reader: Reader) => ({
    address: new URL(path, address).href,
    place,
    reader,
  });
  const seen = {
    untold: await inPhoneTab(at("/greenhouse", "nobody"), (tab) => inPageItself(tab, false)),
    told: await inPhoneTab(at("/greenhouse", "nobody"), (tab) => inPageItself(tab, true)),
    agent: await inPhoneTab(at("/greenhouse", "agent"), (tab) => inPageItself(tab, false)),
    untoldFrame: await inPhoneTab(at("/employer", "nobody"), (tab) => untoldFrame(tab, place)),
    frame: await inPhoneTab(at("/employer", "nobody"), inFrame),
    agentsFrame: await inPhoneTab(at("/employer", "agent"), inFrame),
    byPhone: {
      page: await inPhoneTab(at("/greenhouse", "nobody"), (tab) => byPhone(tab, false)),
      agentsPage: await inPhoneTab(at("/greenhouse", "agent"), (tab) => byPhone(tab, false)),
      frame: await inPhoneTab(at("/employer", "nobody"), (tab) => byPhone(tab, true)),
      agentsFrame: await inPhoneTab(at("/employer", "agent"), (tab) => byPhone(tab, true)),
    },
  };
  writeFileSync(result, JSON.stringify(seen));
}
