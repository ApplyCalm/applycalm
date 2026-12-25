// What tab-host.ts runs for phone-boxes.e2e.ts: a page's alert() and confirm() that the person
// answers on their phone or at the computer, whichever comes first (ARCHITECTURE §8 and §4.4).
// Electron's own code draws each box, into a stand-in for the box of the system.
import { writeFileSync } from "node:fs";
import {
  phoneAnswersBox,
  phoneBoxOf,
  type PhoneBox,
  phoneHearsBoxes,
} from "@applycalm/browser-engine/boxes";
import { PRESS_COUNTS_MS, personHandsBack } from "@applycalm/browser-engine/presses";
import { Schema } from "effect";
import { dialog, type MessageBoxReturnValue, type WebContents } from "electron";
import {
  HEADING,
  inPhoneTab,
  middleOf,
  otherSitesFrame,
  phones,
  type PhoneTab,
} from "./tab-phone.ts";
import { endOf } from "./tab-phone-sends.ts";
import { inPage, type Run } from "./tab-press.ts";

/** The clock runs this far ahead, in place of the time a person takes to read. */
let ahead = 0;

/** A box as the system would show it, and the person's press on one of its buttons. */
interface Drawn {
  readonly words: string;
  readonly press: (button: 0 | 1) => void;
  /** Whether Electron took it off the screen. */
  readonly gone: () => boolean;
}
const drawn: Drawn[] = [];
const readOptions = Schema.decodeUnknownSync(
  Schema.Struct({ message: Schema.String, signal: Schema.instanceOf(AbortSignal) }),
);

/** Keeps every box off the screen, for the whole run. */
export function drawsNothing(): void {
  dialog.showMessageBox = (...given: unknown[]) => {
    const { message: words, signal } = readOptions(given.at(-1));
    const { promise, resolve } = Promise.withResolvers<MessageBoxReturnValue>();
    const press = (response: number) => resolve({ response, checkboxChecked: false });
    signal.addEventListener("abort", () => press(1));
    drawn.push({ words, press, gone: () => signal.aborted });
    return promise;
  };
}

const button = (id: string) => `document.querySelector("${id}")`;
const said = (page: WebContents) => inPage(page, "document.querySelector('output').textContent");
/** What the phone shows of a box, but its number and its site's port, which each run gives anew. */
const shown = (box: PhoneBox | undefined) =>
  box === undefined ? null : [box.kind, box.words, box.site?.replace(/:\d+$/, "") ?? "no site"];

/** Waits for the next box of `page` on the phone. */
function nextBox(page: WebContents): Promise<PhoneBox> {
  return new Promise((done) => {
    const stop = phoneHearsBoxes(page, () => {
      const box = phoneBoxOf(page);
      if (box === undefined) return;
      stop();
      done(box);
    });
  });
}

/** Taps `on` from the phone, and gives the box it opens and the end of the tap. */
async function tapsBox(page: WebContents, on: string) {
  const opens = nextBox(page);
  const tap = phones(page, { kind: "tap", ...(await middleOf(page, button(on))) });
  const box = await opens;
  const last = drawn.at(-1);
  if (last === undefined) throw new Error("Electron drew no box");
  return { box, tap, last };
}

async function answers({ page }: PhoneTab) {
  const heard: unknown[] = [];
  const stop = phoneHearsBoxes(page, () => heard.push(shown(phoneBoxOf(page))));
  const phoneFirst = async (on: string, ok: boolean) => {
    const { box, tap, last } = await tapsBox(page, on);
    const other = phoneAnswersBox(page, box.id + 1, !ok);
    const first = phoneAnswersBox(page, box.id, ok);
    const again = phoneAnswersBox(page, box.id, !ok);
    return { other, first, again, tap: await tap, gone: last.gone(), said: await said(page) };
  };
  const seen = {
    ok: await phoneFirst("#clear", true),
    cancel: await phoneFirst("#clear", false),
    alert: await phoneFirst("#told", true),
  };
  const { box, tap, last } = await tapsBox(page, "#clear");
  last.press(0);
  await tap;
  const computerFirst = { late: phoneAnswersBox(page, box.id, false), said: await said(page) };
  stop();
  return { ...seen, computerFirst, heard };
}

/** One box of the page and one of its frame from another site, open at once. */
async function twoAtOnce({ page }: PhoneTab) {
  const frame = otherSitesFrame(page);
  const first = await tapsBox(page, "#clear");
  const opens = nextBox(page);
  const framed = frame.executeJavaScript("confirm('In the frame?')");
  const second = await opens;
  const inFrame = shown(second);
  const [one, two] = drawn.slice(-2);
  const answered = [phoneAnswersBox(page, second.id, true), await framed];
  const left = shown(phoneBoxOf(page));
  const stays = [one?.gone(), two?.gone()];
  answered.push(phoneAnswersBox(page, first.box.id, true));
  await first.tap;
  return {
    answered,
    inFrame,
    left,
    stays,
    gone: [one?.gone(), two?.gone()],
    said: await said(page),
  };
}

/** One of a frame that may not say where it is from, as its page gave it no site. */
async function nameless({ page }: PhoneTab) {
  // The box after a press is the person's. A slow page may miss the first one.
  const tap = async () => phones(page, { kind: "tap", ...(await middleOf(page, HEADING)) });
  while ((await tap()) !== "sent");
  const opens = nextBox(page);
  await inPage(
    page,
    `(() => { const one = document.createElement("iframe"); one.sandbox = "allow-scripts allow-modals"; one.srcdoc = "<script>alert('Read this')</" + "script>"; document.body.append(one); })(); null`,
  );
  const box = await opens;
  phoneAnswersBox(page, box.id, true);
  return shown(box);
}

/** The form goes where endOf looks for it. */
const SENDS = `document.querySelector("#apply").action = "/sent/redirect"; null`;

/** Whether the form leaves on the phone's OK, after the person read its question for a while. */
async function formLeaves(tab: PhoneTab, before: (page: WebContents) => void) {
  const { page } = tab;
  await inPage(page, SENDS);
  const { box, tap } = await tapsBox(page, "button[type=submit]");
  ahead += PRESS_COUNTS_MS + 1000;
  before(page);
  return endOf(tab, async () => {
    phoneAnswersBox(page, box.id, true);
    return tap;
  });
}

/** A box the page opens with no press is the agent's while it has the tab, so no phone hears it. */
async function agents({ page }: PhoneTab) {
  const heard: unknown[] = [];
  const stop = phoneHearsBoxes(page, () => heard.push(phoneBoxOf(page)));
  const answer = await inPage(page, "confirm('Nobody pressed?')");
  stop();
  return { heard, answer };
}

export async function phoneBoxesOfTab({ page: address, result }: Run): Promise<void> {
  const { now } = Date;
  Date.now = () => now() + ahead;
  drawsNothing();
  const inTab = <A>(search: string, body: (tab: PhoneTab) => Promise<A>) =>
    inPhoneTab({ address: `${address}${search}`, place: "never-shown", reader: "nobody" }, body);
  const seen = {
    agents: await inTab("", agents),
    answers: await inTab("", answers),
    twoAtOnce: await inTab("?framed=form", twoAtOnce),
    nameless: await inTab("", nameless),
    leaves: await inTab("", (tab) => formLeaves(tab, () => undefined)),
    handedBack: await inTab("", (tab) => formLeaves(tab, personHandsBack)),
  };
  writeFileSync(result, JSON.stringify(seen));
}
