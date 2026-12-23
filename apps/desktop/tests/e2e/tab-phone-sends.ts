// What tab-host.ts runs for phone-forms.e2e.ts: which of the phone's taps, texts and keys let a
// form leave, by the engine's own rule of the person's press (ARCHITECTURE §4.4).
import { dropForms } from "@applycalm/browser-engine/held";
import { navigateTab } from "@applycalm/browser-engine/navigate";
import { agentDrives } from "@applycalm/browser-engine/owner";
import { personHandsBack } from "@applycalm/browser-engine/presses";
import type { WebContents, WebFrameMain } from "electron";
import {
  debuggerKeys,
  DRAWN,
  ENTER,
  frameSessionOf,
  inPhoneTab,
  keys,
  middleOf,
  otherSitesFrame,
  scrollsTo,
  taps,
  types,
} from "./tab-phone.ts";
import { inPage, pressesOf, type Run, type Tab } from "./tab-press.ts";

const SUBMIT =
  '[...document.querySelectorAll("form:not([hidden]) button")].find((one) => one.textContent === "Submit application")';
const EMAIL = 'document.querySelector("form:not([hidden]) [name=email]")';
const PAGE_SENDS = 'document.querySelector("form:not([hidden])").requestSubmit(); null';
const FORM = "loads=/sent/redirect";

/** Runs `send`, and says whether the form it sends then left the page or is held there. */
async function endOf(
  page: WebContents,
  waiting: (() => void)[],
  send: () => Promise<unknown>,
): Promise<"left" | "held"> {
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
  await send();
  const end = await ended;
  waiting.length = 0;
  dropForms();
  return end;
}

let opened = 0;
/** Opens the form on a page of its own that drew, with nothing pressed there yet. */
async function openForm({ page, reader, run }: Tab): Promise<void> {
  opened += 1;
  await navigateTab(page, reader, `${run.page}?at=${opened}#${FORM}`, { kind: "job-link" });
  await inPage(page, DRAWN);
  personHandsBack(page);
}

const focus = (within: Pick<WebFrameMain, "executeJavaScript">) =>
  within.executeJavaScript(`${EMAIL}.focus(); null`);

async function inThePage(tab: Tab) {
  const { page, waiting } = tab;
  const ends = (send: () => Promise<unknown>) => endOf(page, waiting, send);
  const tapSubmit = async () => taps(page, await middleOf(page, SUBMIT));
  await openForm(tab);
  const tap = await ends(tapSubmit);
  await openForm(tab);
  let taken = 0;
  const owner = agentDrives(page, () => (taken += 1));
  const takes = { first: await ends(tapSubmit), taken, second: await ends(tapSubmit) };
  owner.stop();
  await openForm(tab);
  await focus(page);
  const text = await ends(async () => {
    await types(page, "mira@example.com");
    await inPage(page, PAGE_SENDS);
  });
  await openForm(tab);
  await focus(page);
  const enter = await ends(() => keys(page, "Enter"));
  await openForm(tab);
  await focus(page);
  const debuggerEnter = await ends(() => debuggerKeys(page, ENTER));
  return { tap, takes, text, enter, debuggerEnter };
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

async function inTheFrame(tab: Tab, session: () => string) {
  const { page, waiting } = tab;
  const ends = (send: () => Promise<unknown>) => endOf(page, waiting, send);
  let frame = await openFramed(tab);
  await scrollsTo(frame, SUBMIT);
  await frame.executeJavaScript(DRAWN);
  const at = await middleOf(frame, SUBMIT);
  const tap = await ends(() => taps(page, at, session()));
  frame = await openFramed(tab);
  await focus(frame);
  // The key reaches nothing, so only what the page sends by itself next can end the form.
  const enterThenPageSends = await ends(async () => {
    await keys(page, "Enter");
    await frame.executeJavaScript(PAGE_SENDS);
  });
  frame = await openFramed(tab);
  await focus(frame);
  const debuggerEnter = await ends(() => debuggerKeys(page, ENTER, session()));
  return { tap, enterThenPageSends, debuggerEnter };
}

/** What the page sends by itself in a window that never shows, after a tap there or with none. */
const lostTap = (address: string, tapped: boolean) =>
  inPhoneTab(
    { address: `${address}#${FORM}`, place: "never-shown", reader: "nobody" },
    async ({ page, waiting }) => {
      await inPage(page, 'window.heard = 0; addEventListener("mousedown", () => (heard += 1)); 0');
      const at = await middleOf(page, 'document.querySelector("h1")');
      if (tapped) await taps(page, at);
      const heard = await inPage(page, "window.heard");
      return { heard, end: await endOf(page, waiting, () => inPage(page, PAGE_SENDS)) };
    },
  );

export async function phoneSendsOfTab(run: Run): Promise<void> {
  const unheard = {
    tapped: await lostTap(run.page, true),
    untouched: await lostTap(run.page, false),
  };
  await pressesOf(run, async (tab) => {
    const session = frameSessionOf(tab.page);
    // The reader takes the tab's debugger, which the phone's input goes through, with its first read.
    await tab.reader.snapshot();
    return { page: await inThePage(tab), frame: await inTheFrame(tab, session), unheard };
  });
}
