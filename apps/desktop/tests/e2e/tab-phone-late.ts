// What tab-host.ts runs for phone-press.e2e.ts too: a page that moves on or changes its focus while
// an input of the phone's is on its way, and what else comes in that time (ARCHITECTURE §8).
import { once } from "node:events";
import { writeFileSync } from "node:fs";
import { agentPressed, pressOn } from "@applycalm/browser-engine/agent-press";
import { agentDrives } from "@applycalm/browser-engine/owner";
import {
  agentMoves,
  countsOnceHeard,
  mayPost,
  personHandsBack,
} from "@applycalm/browser-engine/presses";
import { markPicture, type RemoteInput, remotePress } from "@applycalm/browser-engine/remote-press";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import type { WebContents } from "electron";
import {
  FIRST,
  HEADING,
  inPhoneTab,
  LISTENS,
  middleOf,
  type Opening,
  otherSitesFrame,
  phones,
  type PhoneTab,
  pictured,
  placeInPage,
  scrollsTo,
  taps,
  tellFocus,
} from "./tab-phone.ts";
import { FORM } from "./tab-phone-sends.ts";
import { tapIn } from "./tab-phone-stale.ts";
import { inPage, type Run } from "./tab-press.ts";

const LONG = "a".repeat(40);
/** Longer than what goes in key by key. */
const AT_ONCE = "b".repeat(41);
const BACKSPACE: RemoteInput = { kind: "key", key: "Backspace" };
const UNDRAWN =
  "new Promise((begun) => document.startViewTransition(() => new Promise(() => begun(true))))";

/** Text while a button that sends has the focus, from its start or once the first letter came. */
const onButton = (opening: Opening, moves: boolean) =>
  inPhoneTab(opening, async ({ page }) => {
    await inPage(
      page,
      `const form = document.querySelector("form:not([hidden])");
      window.sent = 0;
      form.onsubmit = (event) => { event.preventDefault(); sent += 1; };
      const send = document.createElement("input");
      send.type = "submit";
      form.append(send);
      form.elements.email.oninput = () => send.focus();
      (${moves} ? form.elements.email : send).focus(); null`,
    );
    const answer = await phones(page, { kind: "text", text: moves ? "a  " : " " });
    return { answer, sent: await inPage(page, "sent") };
  });

/** The page moves on within its document while it draws for `input`, or stays. */
async function whileDrawing(page: WebContents, input: RemoteInput) {
  await inPage(
    page,
    `${LISTENS.replace("null", "")} document.querySelector("form:not([hidden]) input").focus(); null`,
  );
  const made = await pictured(page);
  await inPage(page, 'requestAnimationFrame(() => history.pushState(null, "", "?later")); null');
  const answer = await remotePress(page, made, input);
  return { answer, heard: await inPage(page, "heard") };
}

/** Another application takes the tab while the phone's text goes in. */
async function whileTyping(page: WebContents) {
  const field = 'document.querySelector("form:not([hidden]) input")';
  tabOwners.bindPrimary(page.id, 1);
  await inPage(page, `${field}.focus(); null`);
  const began = inPage(
    page,
    `new Promise((done) => addEventListener("input", done, { once: true })).then(() => true)`,
  );
  const answer = phones(page, { kind: "text", text: LONG });
  await began;
  tabOwners.bindPrimary(page.id, 2);
  const ended = await answer;
  tabOwners.forget(page.id);
  const length = Number(await inPage(page, `${field}.value.length`));
  return { answer: ended, stopped: length > 0 && length < LONG.length };
}

const movesOn = (opening: Opening) =>
  inPhoneTab(opening, async ({ page }) => {
    await tellFocus(page);
    const tap: RemoteInput = { kind: "tap", ...(await middleOf(page, HEADING)) };
    return {
      tap: await whileDrawing(page, tap),
      enter: await whileDrawing(page, { kind: "key", key: "Enter" }),
      text: await whileTyping(page),
    };
  });

/** Input for the frame from another site: a long text, and a key beside the agent and before a drawing. */
const inFrame = (opening: Opening) =>
  inPhoneTab(opening, async ({ page }: PhoneTab) => {
    await tellFocus(page);
    const frame = otherSitesFrame(page);
    await phones(page, await tapIn(page, frame));
    const text = await phones(page, { kind: "text", text: AT_ONCE });
    const owner = agentDrives(page, () => undefined);
    const besideAgent = await phones(page, BACKSPACE);
    const persons = owner.isPersons();
    owner.stop();
    const length = await frame.executeJavaScript(`${FIRST}.value.length`);
    await frame.executeJavaScript(LISTENS);
    await frame.executeJavaScript(UNDRAWN);
    const undrawn = await phones(page, BACKSPACE);
    const heard = await frame.executeJavaScript("heard");
    return { text, besideAgent, persons, length, undrawn, heard };
  });

const HEARS_SCROLL =
  'scrolls = new Promise((heard) => document.querySelector("#list").addEventListener("scroll", () => heard(document.querySelector("#list").scrollTop > 0), { once: true })); null';

/** A list scrolls in a page that stays where it is, so what the picture shows in it moved. */
const inList = (opening: Opening) =>
  inPhoneTab(opening, async ({ page }) => {
    await tellFocus(page);
    await inPage(
      page,
      `document.body.insertAdjacentHTML("afterbegin", '<div id="list" style="height: 90px; overflow: auto"><p style="height: 900px">Teams</p></div>'); null`,
    );
    const at = await middleOf(page, 'document.querySelector("#list")');
    await inPage(page, HEARS_SCROLL);
    const made = await pictured(page);
    const scroll = await remotePress(page, made, { kind: "scroll", ...at, right: 0, down: 40 });
    const tap = await remotePress(page, made, { kind: "tap", ...at });
    const moved = await inPage(page, "scrolls.then((list) => [list, scrollY])");
    return { scroll, tap, moved };
  });

/** A frame whose page works longer on a key than the engine waits. */
const slowKey = (opening: Opening) =>
  inPhoneTab(opening, async ({ page }) => {
    await tellFocus(page);
    const frame = otherSitesFrame(page);
    await phones(page, await tapIn(page, frame));
    await frame.executeJavaScript(`${FIRST}.value = "Mira"; window.ups = 0;
      addEventListener("keyup", () => (ups += 1));
      addEventListener("keydown", () => { const end = Date.now() + 1300; while (Date.now() < end); }); null`);
    const answer = await phones(page, BACKSPACE);
    const seen = await frame.executeJavaScript(`[${FIRST}.value, ups]`);
    return { answer, seen };
  });

/** A tab in the text, which stays in its field. */
const tabInText = (opening: Opening) =>
  inPhoneTab(opening, async ({ page }) => {
    await inPage(page, `${FIRST}.focus(); null`);
    await phones(page, { kind: "text", text: "Mira\tHaddad" });
    return inPage(page, `[${FIRST}.value, document.activeElement.id]`);
  });

/** A picture of a tab that closed. */
async function closed(opening: Opening) {
  const page = await inPhoneTab(opening, async (tab) => tab.page);
  const gone = once(page, "destroyed");
  page.close();
  await gone;
  return (await markPicture(page)) ?? "none";
}

/** A scroll of a page that draws nothing. */
const undrawnScroll = (opening: Opening) =>
  inPhoneTab(opening, async ({ page }) => {
    await tellFocus(page);
    await inPage(page, LISTENS);
    const made = await pictured(page);
    await inPage(page, UNDRAWN);
    const answer = await remotePress(page, made, { kind: "scroll", x: 9, y: 9, right: 0, down: 9 });
    return { answer, heard: await inPage(page, "heard") };
  });

/**
 * Whether a tap counts, and ends the hold of a press of the agent's, after what comes between
 * Electron's word of it and the page's.
 */
const meanwhile = (opening: Opening) =>
  inPhoneTab(opening, async ({ page }) => {
    await tellFocus(page);
    const at = await middleOf(page, HEADING);
    const after = async (step: () => Promise<boolean>) => {
      personHandsBack(page);
      agentPressed(page, Date.now());
      await countsOnceHeard(page, "mouseDown", () => {
        const tapped = taps(page, at);
        return { heard: tapped.then(step), done: tapped };
      });
      return { counts: mayPost(page, Date.now()), held: pressOn(page, Date.now()) };
    };
    return {
      heard: await after(async () => true),
      unheard: await after(async () => false),
      "Hand back": await after(async () => {
        personHandsBack(page);
        return true;
      }),
      "a step of the agent's": await after(() => agentMoves(async () => true)),
    };
  });

/** Whether a tap counts that Electron tells of only after its wait ended, and the one after it. */
const toldLate = (opening: Opening) =>
  inPhoneTab(opening, async ({ page }) => {
    await tellFocus(page);
    const at = await middleOf(page, HEADING);
    // The presses that Chromium still finds the frame of, until `ends` says it gave them up.
    const { promise: done, resolve: ends } = Promise.withResolvers<undefined>();
    const unheard = (first: () => void = () => undefined) =>
      countsOnceHeard(page, "mouseDown", () => {
        first();
        return { heard: Promise.resolve(false), done };
      });
    const tapCounts = async () => {
      personHandsBack(page);
      await taps(page, at);
      return mayPost(page, Date.now());
    };
    await unheard();
    const single = [await tapCounts(), await tapCounts()];
    await unheard();
    await unheard();
    const twice = [await tapCounts(), await tapCounts(), await tapCounts()];
    await unheard(() => page.sendInputEvent({ type: "keyDown", keyCode: "Shift" }));
    const besideShift = [await tapCounts(), await tapCounts()];
    await unheard();
    ends(undefined);
    // A real press comes in a later turn than the end of a command.
    await inPage(page, "null");
    return { once: single, twice, besideShift, neverTold: await tapCounts() };
  });

const STEP =
  '<div id="list" style="height: 60px; overflow: auto"><button id="next" type="button">Next</button><p style="height: 900px"></p><button id="last" type="button">Last</button></div>';

/** Two taps on one picture, of which the first puts another button in the place of its own. */
const nextStep = (opening: Opening) =>
  inPhoneTab(opening, async ({ page }) => {
    await tellFocus(page);
    await inPage(
      page,
      `document.body.insertAdjacentHTML("afterbegin", \`${STEP}\`); window.sent = 0;
      next.onclick = () => { next.textContent = "Send"; next.onclick = () => (sent += 1); }; null`,
    );
    const made = await pictured(page);
    const tap: RemoteInput = { kind: "tap", ...(await middleOf(page, "next")) };
    const answers = [await remotePress(page, made, tap), await remotePress(page, made, tap)];
    return { answers, sent: await inPage(page, "sent") };
  });

/** A key of the phone's that scrolls a list, and a tap on the picture from before it. */
const keyScrolls = (opening: Opening) =>
  inPhoneTab(opening, async ({ page }) => {
    await tellFocus(page);
    await inPage(
      page,
      `document.body.insertAdjacentHTML("afterbegin", \`${STEP}\`); next.focus(); null`,
    );
    const made = await pictured(page);
    const at = await middleOf(page, "next");
    const key = await remotePress(page, made, { kind: "key", key: "Tab" });
    const moved = await inPage(page, '[document.querySelector("#list").scrollTop > 0, scrollY]');
    const tap = await remotePress(page, made, { kind: "tap", ...at });
    return { key, moved, tap };
  });

/** A tap on a button while its page works longer than the engine waits, and one after it. */
const slowTap = (opening: Opening) =>
  inPhoneTab(opening, async ({ page }) => {
    await tellFocus(page);
    await inPage(
      page,
      `document.body.insertAdjacentHTML("afterbegin", \`${STEP}\`); window.clicks = 0;
      next.onclick = () => (clicks += 1);
      addEventListener("pointerdown", () => { const end = Date.now() + 1300; while (Date.now() < end); }, { once: true, capture: true }); null`,
    );
    const at = await middleOf(page, "next");
    const seen = [];
    for (let time = 0; time < 2; time += 1) {
      const answer = await phones(page, { kind: "tap", ...at });
      seen.push([answer, await inPage(page, "clicks")]);
    }
    return seen;
  });

/** Text while a frame from another site took the focus from the page's field, then after a tap there. */
const stolenFocus = (opening: Opening) =>
  inPhoneTab(opening, async ({ page }) => {
    await tellFocus(page);
    const frame = otherSitesFrame(page);
    await inPage(page, 'document.body.prepend(document.createElement("input")); null');
    const own = 'document.querySelector("input")';
    await phones(page, { kind: "tap", ...(await middleOf(page, own)) });
    const text: RemoteInput = { kind: "text", text: "Mira" };
    const first = await phones(page, text);
    await frame.executeJavaScript(`${FIRST}.focus(); null`);
    const [stolen, key] = [await phones(page, text), await phones(page, BACKSPACE)];
    const took = await frame.executeJavaScript(`${FIRST}.value`);
    await phones(page, await tapIn(page, frame));
    const tapped = await phones(page, text);
    const values = [
      await inPage(page, `${own}.value`),
      took,
      await frame.executeJavaScript(`${FIRST}.value`),
    ];
    return { answers: [first, stolen, key, tapped], values };
  });

/** What a tab behind another screen of the app, whose drawings nothing shows, answers to typing on. */
const typesOn = (opening: Opening, framed: boolean) =>
  inPhoneTab({ ...opening, place: "put-away" }, async ({ page }) => {
    const within = framed ? otherSitesFrame(page) : page;
    await scrollsTo(within, FIRST);
    const at = await middleOf(within, FIRST);
    const tap: RemoteInput = { kind: "tap", ...(framed ? await placeInPage(page, at) : at) };
    const answers = new Set<string>();
    for (const letters of ["Mira", "Hadd", "Omar", "Nour"])
      for (const input of [tap, { kind: "text", text: letters } as const, BACKSPACE])
        answers.add(await phones(page, input));
    return [...answers];
  });

export async function phoneLateOfTab({ page: address, result }: Run): Promise<void> {
  const open = (path: string): Opening => ({
    address: new URL(path, address).href,
    place: "never-shown",
    reader: "nobody",
  });
  const form = open(`${address}#${FORM}`);
  const seen = {
    onButton: { first: await onButton(form, false), later: await onButton(form, true) },
    movesOn: await movesOn(form),
    inFrame: await inFrame(open("/employer")),
    inList: await inList(form),
    slowKey: await slowKey(open("/employer")),
    tabInText: await tabInText(open("/greenhouse")),
    closed: await closed(form),
    putAway: {
      page: await typesOn(open("/greenhouse"), false),
      frame: await typesOn(open("/employer"), true),
    },
    undrawnScroll: await undrawnScroll(form),
    meanwhile: await meanwhile(form),
    toldLate: await toldLate(form),
    nextStep: await nextStep(form),
    keyScrolls: await keyScrolls(form),
    slowTap: await slowTap(form),
    stolenFocus: await stolenFocus(open("/employer")),
  };
  writeFileSync(result, JSON.stringify(seen));
}
