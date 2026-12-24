// What tab-host.ts runs for phone-forms.e2e.ts: which of the phone's taps, texts and keys let a
// form leave, by the engine's own rule of the person's press (ARCHITECTURE §4.4).
import { dropForms } from "@applycalm/browser-engine/held";
import { navigateTab } from "@applycalm/browser-engine/navigate";
import { agentDrives } from "@applycalm/browser-engine/owner";
import { asAgent, personHandsBack, personPoints } from "@applycalm/browser-engine/presses";
import type { RemoteInput } from "@applycalm/browser-engine/remote-press";
import type { WebContents, WebFrameMain } from "electron";
import {
  DRAWN,
  inPhoneTab,
  middleOf,
  otherSitesFrame,
  phones,
  type PhoneTab,
  placeInPage,
  scrollsTo,
} from "./tab-phone.ts";
import { inPage, pressesOf, type Run, type Tab } from "./tab-press.ts";

const SUBMIT =
  '[...document.querySelectorAll("form:not([hidden]) button")].find((one) => one.textContent === "Submit application")';
const EMAIL = 'document.querySelector("form:not([hidden]) [name=email]")';
const HEADING = 'document.querySelector("h1")';
export const PAGE_SENDS = 'document.querySelector("form:not([hidden])").requestSubmit(); null';
export const FORM = "loads=/sent/redirect";
const ENTER: RemoteInput = { kind: "key", key: "Enter" };
const TEXT: RemoteInput = { kind: "text", text: "mira@example.com" };

/** Runs `send`, and says what it gave and whether the form then left the page or is held there. */
export async function endOf(
  { page, waiting }: Pick<PhoneTab, "page" | "waiting">,
  send: () => Promise<unknown>,
) {
  const ended = new Promise<"left" | "held">((done) => {
    const arrives = (_event: unknown, address: string) => {
      if (!new URL(address).pathname.startsWith("/sent/")) return;
      page.off("did-frame-navigate", arrives);
      done("left");
    };
    page.on("did-frame-navigate", arrives);
    waiting.push(() => {
      page.off("did-frame-navigate", arrives);
      done("held");
    });
  });
  const gave = await send();
  const end = await ended;
  waiting.length = 0;
  dropForms();
  return { gave, end };
}

/** Taps the middle of what `script` gives in `page`. */
export const tapsOn = async (page: WebContents, script: string) =>
  phones(page, { kind: "tap", ...(await middleOf(page, script)) });

let opened = 0;
/** Opens the form on a page of its own that drew, with nothing pressed there yet. */
async function openForm({ page, reader, run }: Tab): Promise<void> {
  opened += 1;
  await navigateTab(page, reader, `${run.page}?at=${opened}#${FORM}`, { kind: "job-link" });
  await inPage(page, DRAWN);
  personHandsBack(page);
}

/** Opens the form, and says how it ends once `send` ran on it. */
async function ends(tab: Tab, send: (page: WebContents) => Promise<unknown>) {
  await openForm(tab);
  return endOf(tab, () => send(tab.page));
}

/** Sends `input`, then lets the page send its form by itself. */
const thenPageSends = (input: RemoteInput) => async (page: WebContents) => {
  const gave = await phones(page, input);
  await inPage(page, PAGE_SENDS);
  return gave;
};

/** The agent drives the tab, and the phone's inputs come one after another. */
async function onAgentsTab(tab: Tab) {
  const { page } = tab;
  await openForm(tab);
  let taken = 0;
  const owner = agentDrives(page, () => (taken += 1));
  await inPage(page, `${EMAIL}.focus(); null`);
  const text = await endOf(tab, () => thenPageSends(TEXT)(page));
  const holds = await inPage(page, `${EMAIL}.value`);
  const untouched = taken;
  const first = await endOf(tab, () => tapsOn(page, SUBMIT));
  const second = await endOf(tab, () => tapsOn(page, SUBMIT));
  owner.stop();
  await openForm(tab);
  const next = agentDrives(page, () => (taken += 1));
  await inPage(page, `${EMAIL}.focus(); null`);
  const enter = await endOf(tab, () => phones(page, ENTER));
  next.stop();
  return { text, holds, untouched, first, second, enter, taken };
}

async function inThePage(tab: Tab) {
  const { page } = tab;
  const focusEmail = () => inPage(page, `${EMAIL}.focus(); null`);
  const keyed = async (input: RemoteInput) => {
    await focusEmail();
    return thenPageSends(input)(page);
  };
  return {
    tap: await ends(tab, () => tapsOn(page, SUBMIT)),
    // As at the window, a press anywhere in the page counts for what the page then sends.
    aside: await ends(tab, async () => {
      const gave = await tapsOn(page, HEADING);
      await inPage(page, PAGE_SENDS);
      return gave;
    }),
    enter: await ends(tab, async () => {
      await focusEmail();
      return phones(page, ENTER);
    }),
    text: await ends(tab, () => keyed(TEXT)),
    // The text ends what the tap on its field counted for.
    tapThenText: await ends(tab, async () => {
      await tapsOn(page, EMAIL);
      return thenPageSends(TEXT)(page);
    }),
    newLine: await ends(tab, () => keyed({ kind: "text", text: "\n" })),
    newLineValue: await (async () => {
      await openForm(tab);
      await focusEmail();
      await inPage(page, 'window.sent = 0; addEventListener("submit", () => (sent += 1)); null');
      for (const text of ["a\n", "\n", "b\r\nc"]) await phones(page, { kind: "text", text });
      return inPage(page, `[${EMAIL}.value, sent]`);
    })(),
    whileAgentActs: await ends(tab, () => asAgent(page, () => tapsOn(page, SUBMIT))),
    agentsTab: await onAgentsTab(tab),
  };
}

/** Puts the form in the frame from another site of an employer's page, and gives that frame. */
async function openFramed({ page, reader, run }: Tab): Promise<WebFrameMain> {
  opened += 1;
  const { href } = new URL(`/employer?at=${opened}`, run.page);
  await navigateTab(page, reader, href, { kind: "job-link" });
  await inPage(
    page,
    `new Promise((done) => { const one = document.querySelector("iframe"); one.addEventListener("load", () => done(true), { once: true }); one.src = new URL("/person-sends?at=${opened}#${FORM}", one.src).href; })`,
  );
  const frame = otherSitesFrame(page);
  await frame.executeJavaScript(DRAWN);
  personHandsBack(page);
  return frame;
}

async function inTheFrame(tab: Tab) {
  const { page } = tab;
  const framed = async (send: (frame: WebFrameMain) => Promise<unknown>) => {
    const frame = await openFramed(tab);
    return endOf(tab, () => send(frame));
  };
  const tapIn = async (frame: WebFrameMain, script: string) => {
    await scrollsTo(frame, script);
    const at = await placeInPage(page, await middleOf(frame, script));
    return phones(page, { kind: "tap", ...at });
  };
  /** Sends `input` in the frame's field, which a tap put the focus in, then lets its page send. */
  const keyed = (input: RemoteInput, sends: boolean) => async (frame: WebFrameMain) => {
    await tapIn(frame, EMAIL);
    // That tap would count for the form too, and this asks what the input after it does. Unlike
    // Hand back, this leaves the tab in the phone's hands, so its next key may go to the frame.
    personPoints(page)();
    const gave = await phones(page, input);
    if (sends) await frame.executeJavaScript(PAGE_SENDS);
    return gave;
  };
  return {
    tap: await framed((frame) => tapIn(frame, SUBMIT)),
    enter: await framed(keyed(ENTER, false)),
    backspaceThenPageSends: await framed(keyed({ kind: "key", key: "Backspace" }, true)),
    text: await framed(keyed(TEXT, true)),
  };
}

/** What the page sends by itself in a window that never shows, after a tap there. */
const neverShown = (address: string, script: string) =>
  inPhoneTab(
    { address: `${address}#${FORM}`, place: "never-shown", reader: "nobody" },
    async (tab) => {
      await inPage(
        tab.page,
        'window.heard = 0; addEventListener("mousedown", () => (heard += 1)); 0',
      );
      const { gave, end } = await endOf(tab, async () => ({
        answer: await tapsOn(tab.page, script),
        heard: await inPage(tab.page, "window.heard"),
      }));
      return { gave, end };
    },
  );

export async function phoneSendsOfTab(run: Run): Promise<void> {
  const unseen = await neverShown(run.page, SUBMIT);
  await pressesOf(run, async (tab) => {
    // The reader takes the tab's debugger, which the phone's input goes through, with its first read.
    await tab.reader.snapshot();
    return { page: await inThePage(tab), frame: await inTheFrame(tab), unseen };
  });
}
