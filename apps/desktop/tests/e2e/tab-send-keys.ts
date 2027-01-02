// What tab-host.ts runs for send-keys.e2e.ts: forms of person-sends.html the person sends with the
// keyboard, and how the watch of sent forms says that each ended. DevTools sends no key the app
// hears as a person's, so Electron sends these. A window that never shows passes none on to its
// page, so the page then does what the key would have it do.
import { once } from "node:events";
import { endSends, pendingSends, type SendEnd } from "@applycalm/browser-engine/send-watch";
import { navigateTab } from "@applycalm/browser-engine/navigate";
import type { WebContents } from "electron";
import { takesFind } from "../../src/main/page-find.ts";
import { menuOnly, noUse, takenByApp } from "../../src/main/page-keys.ts";
import { inPage, pressesOf, type Run, type Tab } from "./tab-press.ts";
import { until } from "./until.ts";

const ends: ((end: SendEnd) => void | Promise<void>)[] = [];
const nextEnd = () => new Promise<SendEnd>((done) => ends.push(done));

/** The person presses `key`, or keeps it down when `held`, after which the page runs `then`. */
async function presses(page: WebContents, key: string, then: string, held = false): Promise<void> {
  const heard = once(page, "before-input-event");
  page.sendInputEvent({ type: "keyDown", keyCode: key });
  await heard;
  await inPage(page, `${then}; null`);
  if (!held) return page.sendInputEvent({ type: "keyUp", keyCode: key });
  const again = once(page, "before-input-event");
  page.sendInputEvent({ type: "keyDown", keyCode: key, modifiers: ["isautorepeat"] });
  await again;
}

const MAC = process.platform === "darwin";
const findKey = takesFind(() => undefined);

/** The person presses the shortcut of `mod` and `key` in the page. */
async function shortcut(page: WebContents, key: string): Promise<void> {
  const mod = MAC ? "meta" : "control";
  page.sendInputEvent({ type: "keyDown", keyCode: mod });
  const heard = once(page, "before-input-event");
  page.sendInputEvent({ type: "keyDown", keyCode: key, modifiers: [mod] });
  await heard;
}

const APPLICATION = 1;

let opened = 0;

/** Opens the form `form` names on a page of its own. */
async function opens({ page, reader, run }: Tab, form: string): Promise<void> {
  // One address twice in a row would stay on the page whose form left.
  opened += 1;
  const address = `${run.page}?form=${opened}#${form}`;
  await navigateTab(page, reader, address, { kind: "job-link" });
  page.focus();
}

/** Opens the form `form` names, runs `send`, and gives how the form ended. */
async function endOf(tab: Tab, form: string, send: () => Promise<void>) {
  await opens(tab, form);
  const end = nextEnd();
  await send();
  return (await end).outcome;
}

const FOCUS_EMAIL = 'document.querySelector("form:not([hidden]) [name=email]").focus()';
const FOCUS_BESIDE =
  'document.querySelector("#inside").contentDocument.querySelector("[name=find]").focus()';

/** Ends once the frame beside the form shows its box. */
const BESIDE_LOADED =
  'new Promise((done) => { const inside = document.querySelector("#inside"); const ready = () => inside.contentDocument.querySelector("[name=find]") !== null; if (ready()) done(true); else inside.addEventListener("load", () => done(true)); })';

const SENDS = 'document.querySelector("form:not([hidden])").requestSubmit()';

/** Opens the form `form` names, runs `send`, and quits. Gives what was told by the end of that. */
async function quits(tab: Tab, form: string, send: () => Promise<void>) {
  await opens(tab, form);
  let told: SendEnd["outcome"] | undefined;
  ends.push(async ({ outcome }) => {
    // The app saves it meanwhile, which takes a moment as an answer of the page does.
    await inPage(tab.page, "null");
    told = outcome;
  });
  await send();
  await endSends();
  return told;
}

/** Waits until the form is on its way. */
const leaves = () => until("form on its way", async () => (await pendingSends(APPLICATION)).at(0));

async function sendsIn(tab: Tab) {
  const { page } = tab;
  return {
    // The shortcuts the app and its find take from the page change nothing on it.
    shortcut: await endOf(tab, "script=/sent/slow", async () => {
      await inPage(page, FOCUS_EMAIL);
      await presses(page, "Enter", SENDS);
      await shortcut(page, "k");
      await shortcut(page, "f");
    }),
    // The page hears a copy too, but nothing on it changes.
    copies: await endOf(tab, "script=/sent/slow", async () => {
      await inPage(page, FOCUS_EMAIL);
      await presses(page, "Enter", SENDS);
      await shortcut(page, "c");
    }),
    // Select all can choose in a list, and a page may show an older application for that.
    chooses: await endOf(tab, "script=/sent/slow", async () => {
      await inPage(page, FOCUS_EMAIL);
      await presses(page, "Enter", SENDS);
      await shortcut(page, "a");
      await inPage(page, 'document.querySelector("#older").click(); null');
    }),
    enter: await endOf(tab, "loads=/sent/redirect", async () => {
      await inPage(page, FOCUS_EMAIL);
      await presses(page, "Enter", SENDS);
    }),
    // A key that stays down, and Shift alone, are no other press.
    stays: await endOf(tab, "script=/sent/slow", async () => {
      await inPage(page, FOCUS_EMAIL);
      await presses(page, "Enter", SENDS, true);
      await presses(page, "Shift", "null");
    }),
    // A box in the frame had the focus before.
    beside: await endOf(tab, "beside=0", async () => {
      await inPage(page, BESIDE_LOADED);
      await inPage(page, FOCUS_BESIDE);
      await inPage(page, FOCUS_EMAIL);
      await presses(page, "Enter", SENDS);
    }),
    // The key shows an older application while the site has yet to answer.
    older: await endOf(tab, "script=/sent/slow", async () => {
      await inPage(page, FOCUS_EMAIL);
      await presses(page, "Enter", SENDS);
      await presses(page, "o", 'document.querySelector("#older").click()');
    }),
    // The last step's button may send the form, whatever its name says.
    quits: await quits(tab, "continues=/sent/slow", async () => {
      await inPage(page, 'document.querySelector("#goes").focus()');
      await presses(page, "Enter", 'document.querySelector("#goes").click()');
      await leaves();
    }),
    // The app still saves how the form ended.
    quitsSaving: await quits(tab, "script=/sent/slow", async () => {
      await inPage(page, FOCUS_EMAIL);
      await presses(page, "Enter", SENDS);
      await leaves();
      await presses(page, "o", "null");
    }),
  };
}

export const sendKeysOfTab = (run: Run): Promise<void> =>
  pressesOf(run, sendsIn, {
    sends: { begins: () => ({ application: APPLICATION, tell: (end) => ends.shift()?.(end) }) },
    takesKey: (input) => findKey(input) || takenByApp(input, MAC) !== undefined,
    menuOnly: (input) => menuOnly(input, process.platform),
    noUse: (input) => noUse(input, process.platform),
  });
