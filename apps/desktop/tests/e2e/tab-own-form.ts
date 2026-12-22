// What tab-host.ts runs for own-form.e2e.ts: answers questions with buttons on an employer's own
// form, which no playbook knows, and tries the buttons there that take no answer.
import { writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { actTab } from "@applycalm/browser-engine/act";
import { elementsOf } from "@applycalm/browser-engine/elements";
import { navigateTab } from "@applycalm/browser-engine/navigate";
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
async function answersOf(reader: PageReader, run: Run, confirmedSites = [run.page]) {
  const read = await reader.snapshot();
  const found = [...elementsOf("read" in read ? read.read.tree : "")];
  const ended = new AbortController().signal;
  const scope = { folder: dirname(run.result), confirmedSites, ended };
  const refOf = (name: string) => found.find(([, seen]) => seen.name === name)?.[0] ?? "";
  const tick: Answer = (name, checked = true) =>
    actTab(reader, scope, { kind: "check", ref: refOf(name), checked });
  const click = (name: string) => actTab(reader, scope, { kind: "click", ref: refOf(name) });
  return { tick, click };
}

const pressedIn = async (page: WebContents): Promise<unknown> =>
  page.executeJavaScript("window.pressed.splice(0)");

const chosenIn = async (page: WebContents): Promise<unknown> =>
  page.executeJavaScript(
    `[...document.querySelectorAll("[aria-pressed=true], [aria-checked=true]")].map((one) => one.textContent.trim() || one.parentElement.textContent.trim())`,
  );

async function answerIn(reader: PageReader, page: WebContents, run: Run) {
  const { tick, click } = await answersOf(reader, run);
  const answered = {
    pair: await tick("Yes"),
    // The page clears a chosen answer that is pressed again, so this one presses nothing.
    again: await tick("Yes"),
    radio: await tick("Two months"),
    slow: await tick("Rarely"),
    box: await tick("I agree to the privacy notice"),
  };
  const [presses, chosen] = [await pressedIn(page), await chosenIn(page)];
  const cleared = [await tick("Yes", false), await pressedIn(page)];
  const refused = {
    private: await tick("Current"),
    noAnswer: await tick("Next"),
    untyped: await tick("Send it"),
    submits: await tick("Send and agree"),
    clicked: await click("No"),
    next: await click("Next"),
    dead: await tick("Keep me posted"),
    unconfirmed: await (await answersOf(reader, run, [])).tick("No"),
  };
  const after = await pressedIn(page);
  const { tick: stale } = await answersOf(reader, run);
  await page.executeJavaScript(
    `document.getElementById("renamed").textContent = "Send"; undefined`,
  );
  const renamed = await stale("Weekends");
  const posts = await (await answersOf(reader, run)).tick("Quick apply");
  return { answered, presses, chosen, cleared, refused, after, renamed, posts };
}

export async function ownFormOfTab(run: Run): Promise<void> {
  const window = new BrowserWindow({
    show: false,
    ...SIZE,
    webPreferences: { backgroundThrottling: false },
  });
  const { page, place } = openTab(window, {
    onState: () => undefined,
    downloads: () => undefined,
    personDrives: () => false,
    forms: { takes: () => false, held: () => undefined, ended: () => undefined },
  });
  place({ x: 0, y: 0, ...SIZE });
  const reader = pageReaderFor(page);
  try {
    await navigateTab(page, reader, run.page, { kind: "job-link" });
    writeFileSync(run.result, JSON.stringify(await answerIn(reader, page, run)));
  } finally {
    await reader.close();
    window.destroy();
  }
}
