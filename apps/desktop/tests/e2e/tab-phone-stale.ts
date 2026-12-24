// What tab-host.ts runs for phone-press.e2e.ts too: what moves under a picture or an input of the
// phone's without a navigation of the page, such as a scroll inside it, a step the agent or the
// person at the window takes, Hand back, and a frame that takes the focus (ARCHITECTURE §8).
import { once } from "node:events";
import { writeFileSync } from "node:fs";
import { agentDrives } from "@applycalm/browser-engine/owner";
import { asAgent, mayPost, personHandsBack } from "@applycalm/browser-engine/presses";
import { type RemoteInput } from "@applycalm/browser-engine/remote-press";
import { Schema } from "effect";
import type { WebContents, WebFrameMain } from "electron";
import {
  FIRST,
  HEADING,
  inPhoneTab,
  middleOf,
  type Opening,
  otherSitesFrame,
  phones,
  phonesOn,
  pictured,
  placeInPage,
  scrollsTo,
  taps,
  tellFocus,
} from "./tab-phone.ts";
import { FORM } from "./tab-phone-sends.ts";
import { inPage, type Run } from "./tab-press.ts";

const MIRA: RemoteInput = { kind: "text", text: "Mira Haddad" };

/** The tap on the first field of `frame`, which it scrolls to. */
export async function tapIn(page: WebContents, frame: WebFrameMain): Promise<RemoteInput> {
  await scrollsTo(frame, FIRST);
  return { kind: "tap", ...(await placeInPage(page, await middleOf(frame, FIRST))) };
}

/** A frame from another site takes the focus once the page's field heard the first letter. */
const stolenMidText = (opening: Opening) =>
  inPhoneTab(opening, async ({ page }) => {
    await tellFocus(page);
    const frame = otherSitesFrame(page);
    await inPage(page, 'document.body.prepend(document.createElement("input")); null');
    const own = 'document.querySelector("input")';
    await phones(page, { kind: "tap", ...(await middleOf(page, own)) });
    await frame.executeJavaScript(
      `addEventListener("message", ({ data }) => data === "now" && ${FIRST}.focus()); null`,
    );
    await inPage(
      page,
      `${own}.addEventListener("input", () => frames[0].postMessage("now", "*"), { once: true }); null`,
    );
    const answer = await phones(page, { kind: "text", text: "Mira Haddad ".repeat(3) });
    return { answer, few: await frame.executeJavaScript(`${FIRST}.value.length < 5`) };
  });

/** The frame the phone tapped goes on to another page, which puts the focus in a field. */
const tappedMovesOn = (opening: Opening) =>
  inPhoneTab(opening, async ({ page }) => {
    await tellFocus(page);
    await phones(page, await tapIn(page, otherSitesFrame(page)));
    const moved = once(page, "did-frame-finish-load");
    await otherSitesFrame(page).executeJavaScript(
      'setTimeout(() => location.assign("?next")); null',
    );
    await moved;
    const next = otherSitesFrame(page);
    await next.executeJavaScript(`${FIRST}.focus(); null`);
    const answer = await phones(page, MIRA);
    return { answer, value: await next.executeJavaScript(`${FIRST}.value`) };
  });

const LISTS =
  '<div id="list" style="height: 60px; overflow: auto"><button id="next" type="button">Next</button><p style="height: 900px"></p></div><div id="other" style="height: 60px; overflow: auto"><p style="height: 900px"></p></div>';
const withLists = (page: WebContents) =>
  inPage(
    page,
    `document.body.insertAdjacentHTML("afterbegin", \`${LISTS}\`); window.sent = 0; null`,
  );

/** Scrolls `element` by its page's own script, and ends once the page told of it. */
const scrollsBy = (within: Pick<WebContents, "executeJavaScript">, element: string) =>
  within.executeJavaScript(
    `new Promise((done) => { addEventListener("scroll", () => done(true), { once: true, capture: true }); ${element}.scrollTop += 40; })`,
  );

/** What a tap on an older picture gets once `element`, a list, scrolled by itself. */
const listScrolls = (opening: Opening, element: string) =>
  inPhoneTab(opening, async ({ page }) => {
    await tellFocus(page);
    await withLists(page);
    const at = await middleOf(page, "next");
    const made = await pictured(page);
    await scrollsBy(page, element);
    return phonesOn(page, made, { kind: "tap", ...at });
  });

const readTree = Schema.decodeUnknownSync(
  Schema.Struct({ frameTree: Schema.Struct({ frame: Schema.Struct({ id: Schema.String }) }) }),
);
const readWorld = Schema.decodeUnknownSync(Schema.Struct({ executionContextId: Schema.Number }));
const readCount = Schema.decodeUnknownSync(
  Schema.Struct({ result: Schema.Struct({ value: Schema.Number }) }),
);

/** How many scrolled lists the engine keeps in its own world of the page. */
async function listsKept({ debugger: debuggee }: WebContents): Promise<number> {
  const { frameTree } = readTree(await debuggee.sendCommand("Page.getFrameTree"));
  const world = { frameId: frameTree.frame.id, worldName: "applycalm-phone" };
  const { executionContextId: contextId } = readWorld(
    await debuggee.sendCommand("Page.createIsolatedWorld", world),
  );
  const expression = "listScrolls.last.size";
  const count = { expression, contextId, returnByValue: true };
  return readCount(await debuggee.sendCommand("Runtime.evaluate", count)).result.value;
}

/** A list that scrolled leaves the page and comes back at its start. */
const listLeaves = (opening: Opening) =>
  inPhoneTab(opening, async ({ page }) => {
    await tellFocus(page);
    await withLists(page);
    const at = await middleOf(page, "next");
    const made = await pictured(page);
    await scrollsBy(page, "list");
    const scrolled = await listsKept(page);
    await inPage(page, "window.gone = list; gone.remove(); null");
    await pictured(page);
    const left = await listsKept(page);
    await inPage(page, "document.body.prepend(gone); null");
    const tap = await phonesOn(page, made, { kind: "tap", ...at });
    return { kept: [scrolled, left], tap };
  });

const frameScrolls = (opening: Opening) =>
  inPhoneTab(opening, async ({ page }) => {
    await tellFocus(page);
    const frame = otherSitesFrame(page);
    const at = await placeInPage(page, await middleOf(frame, HEADING));
    const made = await pictured(page);
    await scrollsBy(frame, "document.scrollingElement");
    return phonesOn(page, made, { kind: "tap", ...at });
  });

/** A press of `by`'s that puts another button in the place of the one the picture shows. */
const steps = (opening: Opening, by: (page: WebContents, press: () => Promise<void>) => unknown) =>
  inPhoneTab(opening, async ({ page }) => {
    await tellFocus(page);
    await withLists(page);
    await inPage(
      page,
      'next.onclick = () => { next.textContent = "Send"; next.onclick = () => (sent += 1); }; null',
    );
    const at = await middleOf(page, "next");
    const made = await pictured(page);
    await by(page, () => taps(page, at));
    const answer = await phonesOn(page, made, { kind: "tap", ...at });
    return { answer, sent: await inPage(page, "sent") };
  });

/** A tap that waits for a drawing while the person hands the tab back, and the agent then drives. */
const handedBack = (opening: Opening, drives: boolean) =>
  inPhoneTab(opening, async ({ page }) => {
    await tellFocus(page);
    const at = await middleOf(page, HEADING);
    const made = await pictured(page);
    await inPage(
      page,
      "new Promise((begun) => document.startViewTransition(() => new Promise((done) => { window.draws = done; begun(true); })))",
    );
    const tapped = phonesOn(page, made, { kind: "tap", ...at });
    personHandsBack(page);
    const owner = drives ? agentDrives(page, () => undefined) : undefined;
    await inPage(page, "draws(); null");
    const answer = await tapped;
    const seen = { answer, counts: mayPost(page, Date.now()), persons: owner?.isPersons() };
    owner?.stop();
    return { ...seen, persons: seen.persons === true };
  });

export async function phoneStaleOfTab({ page: address, result }: Run): Promise<void> {
  const open = (path: string): Opening => ({
    address: new URL(path, address).href,
    place: "never-shown",
    reader: "nobody",
  });
  const form = open(`${address}#${FORM}`);
  const seen = {
    stolenMidText: await stolenMidText(open("/employer")),
    tappedMovesOn: await tappedMovesOn(open("/employer")),
    list: await listScrolls(form, "list"),
    // A list elsewhere in the page moves nothing under the tap.
    otherList: await listScrolls(form, "other"),
    listLeaves: await listLeaves(form),
    frame: await frameScrolls(open("/employer")),
    agent: await steps(form, (page, press) => asAgent(page, press)),
    window: await steps(form, (_page, press) => press()),
    handedBack: await handedBack(form, false),
    drivenSince: await handedBack(form, true),
  };
  writeFileSync(result, JSON.stringify(seen));
}
