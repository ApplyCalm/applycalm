// What tab-host.ts runs for own-form.e2e.ts: answers questions with buttons on an employer's own
// form, which no playbook knows, and tries the buttons there that take no answer.
import { writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { actTab, type ActScope } from "@applycalm/browser-engine/act";
import { elementsOf } from "@applycalm/browser-engine/elements";
import { navigateTab } from "@applycalm/browser-engine/navigate";
import { PersonsTab } from "@applycalm/browser-engine/owner";
import { type PageReader, pageReaderFor } from "@applycalm/browser-engine/snapshot";
import { openTab } from "@applycalm/browser-engine/tab";
import { BrowserWindow, type WebContents } from "electron";

const SIZE = { width: 1000, height: 800 };

interface Run {
  readonly page: string;
  readonly result: string;
}

type Answer = (name: string, checked?: boolean) => ReturnType<typeof actTab>;

/** Ticks by the name of a button, a box or a choice, each by a ref of one read. */
async function answersOf(
  reader: PageReader,
  run: Run,
  { confirmedSites = [run.page], mayDrive = () => undefined }: Partial<ActScope> = {},
) {
  const read = await reader.snapshot();
  const found = [...elementsOf("read" in read ? read.read.tree : "")];
  const ended = new AbortController().signal;
  const scope = { folder: dirname(run.result), confirmedSites, ended, mayDrive };
  const refOf = (name: string) => found.find(([, seen]) => seen.name === name)?.[0] ?? "";
  const tick: Answer = (name, checked = true) =>
    actTab(reader, scope, { kind: "check", ref: refOf(name), checked });
  const click = (name: string) => actTab(reader, scope, { kind: "click", ref: refOf(name) });
  const select = (name: string, option: string) =>
    actTab(reader, scope, { kind: "select", ref: refOf(name), option });
  // A read leaves out a name past 900 characters.
  const unnamed = found.find(([, { role, name }]) => role === "checkbox" && name === "")?.[0] ?? "";
  const long = () => actTab(reader, scope, { kind: "check", ref: unnamed, checked: true });
  return { tick, click, select, long };
}

const pressedIn = async (page: WebContents): Promise<unknown> =>
  page.executeJavaScript("window.pressed.splice(0)");

const chosenIn = async (page: WebContents): Promise<unknown> =>
  page.executeJavaScript(
    `[...document.querySelectorAll("[aria-pressed=true], [aria-checked=true]")].map((one) => (one.textContent.trim() || one.parentElement.textContent.trim()).slice(0, 30))`,
  );

interface Held {
  held: number;
}

async function answerIn(reader: PageReader, page: WebContents, run: Run, forms: Held) {
  const { tick, click, select, long } = await answersOf(reader, run);
  const answered = {
    pair: await tick("Yes"),
    // The page clears a chosen answer that is pressed again, so this one presses nothing.
    again: await tick("Yes"),
    radio: await tick("Two months"),
    slow: await tick("Rarely"),
    box: await tick("I agree to the privacy notice"),
    held: await tick("Yes, I do"),
    long: await long(),
    // The group's own name asks, though a field stands before it.
    grouped: await tick("I drive"),
    // The element that should name this group is not on the page, so its own label does.
    unlabelled: await tick("I cook"),
  };
  const [presses, chosen] = [await pressedIn(page), await chosenIn(page)];
  const cleared = [await tick("Yes", false), await pressedIn(page)];
  const refused = {
    private: await tick("Current"),
    // The question stands in plain text over the buttons, in no group.
    privateBeside: await tick("January"),
    privatePastHow: await tick("Later"),
    privatePastLabel: await tick("Sole"),
    privateLabel: await tick("August"),
    // Each button has a label of its own, which says the answer again.
    privateLabelled: await tick("Autumn"),
    // Its label says more than the button does.
    privateInLabel: await tick("By transfer"),
    privateByInput: await tick("March"),
    pastField: await tick("June"),
    unasked: await tick("Weekly"),
    choicePastField: await tick("November"),
    unread: await tick("Paper"),
    alone: await tick("Keep me posted"),
    sends: await tick("Submit application"),
    noAnswer: await tick("Next"),
    untyped: await tick("Any day"),
    submits: await tick("Send and agree"),
    linked: await tick("Evenings"),
    clicked: await click("No"),
    next: await click("Next"),
    list: await select("Languages", "Arabic"),
    dead: await tick("Mornings"),
    unconfirmed: await (await answersOf(reader, run, { confirmedSites: [] })).tick("No"),
  };
  const after = await pressedIn(page);
  const { tick: stale } = await answersOf(reader, run);
  await page.executeJavaScript(
    `document.getElementById("renamed").textContent = "Send"; undefined`,
  );
  const renamed = await stale("Weekends");
  // A form the tab stopped is the person's to send, so a fill turn gives them the tab at once.
  const mayDrive = () => {
    if (forms.held > 0) throw new PersonsTab();
  };
  const posts = await (await answersOf(reader, run, { mayDrive })).tick("Weekdays");
  const leaves = await (await answersOf(reader, run)).tick("Holidays");
  return { answered, presses, chosen, cleared, refused, after, renamed, posts, leaves };
}

export async function ownFormOfTab(run: Run): Promise<void> {
  const window = new BrowserWindow({
    show: false,
    ...SIZE,
    webPreferences: { backgroundThrottling: false },
  });
  const forms = { held: 0 };
  const { page, place } = openTab(window, {
    onState: () => undefined,
    downloads: () => undefined,
    personDrives: () => false,
    agentHas: () => true,
    noMoreBoxes: () => "",
    forms: { takes: () => true, held: () => (forms.held += 1), ended: () => undefined },
  });
  place({ x: 0, y: 0, ...SIZE });
  const reader = pageReaderFor(page);
  try {
    await navigateTab(page, reader, run.page, { kind: "job-link" });
    writeFileSync(run.result, JSON.stringify(await answerIn(reader, page, run, forms)));
  } finally {
    await reader.close();
    window.destroy();
  }
}
