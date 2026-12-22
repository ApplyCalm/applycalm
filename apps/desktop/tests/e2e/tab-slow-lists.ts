// What tab-host.ts runs for slow-lists.e2e.ts: chooses in drawn lists that load their options, and
// asks for options they do not have.
import { writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { actTab } from "@applycalm/browser-engine/act";
import { elementsOf } from "@applycalm/browser-engine/elements";
import type { GuardPlaybook } from "@applycalm/browser-engine/guard/act";
import { navigateTab } from "@applycalm/browser-engine/navigate";
import { type PageReader, pageReaderFor } from "@applycalm/browser-engine/snapshot";
import { openTab } from "@applycalm/browser-engine/tab";
import { BrowserWindow } from "electron";

const SIZE = { width: 1000, height: 800 };
const TESTED: GuardPlaybook = {
  status: "tested",
  allowedButtons: [],
  submitRequests: [],
  multiStep: false,
};

interface Run {
  readonly page: string;
  readonly result: string;
}

const scopeOf = (run: Run) => ({
  folder: dirname(run.result),
  confirmedSites: [run.page],
  ended: new AbortController().signal,
  playbookFor: () => TESTED,
});

/** Reads the page once, and gives the choosing in its lists by the refs of that one read. */
async function listsOf(reader: PageReader, run: Run) {
  const read = await reader.snapshot();
  const found = [...elementsOf("read" in read ? read.read.tree : "")];
  const scope = scopeOf(run);
  return (name: string, option: string) => {
    const list = found.find(([, seen]) => seen.role === "combobox" && seen.name === name);
    return actTab(reader, scope, { kind: "select", ref: list?.[0] ?? "", option });
  };
}

/** Three choices by one read's refs, as an agent makes them that takes an option from a refusal. */
async function chooseFromOneRead(reader: PageReader, run: Run) {
  const pick = await listsOf(reader, run);
  const source = "How did you hear about this job?";
  return [
    await pick(source, "Mars"),
    await pick(source, "A friend"),
    await pick("Country", "Country 2"),
  ];
}

/** Loads the page again in a frame of its own, and waits until that document is in. */
const loadInFrame = async (reader: PageReader, address: string) =>
  reader.inRead((tab) =>
    tab.evaluate(async (src) => {
      const frame = document.querySelector("iframe") ?? document.createElement("iframe");
      const { promise, resolve } = Promise.withResolvers<void>();
      frame.addEventListener("load", () => resolve(), { once: true });
      frame.src = src;
      if (!frame.isConnected) document.body.append(frame);
      await promise;
    }, address),
  );

/** Types by one ref of a framed field, before the frame's document goes and after another came. */
async function typeInFrame(reader: PageReader, run: Run) {
  await loadInFrame(reader, `${run.page}?framed=1`);
  const read = await reader.snapshot();
  const found = [...elementsOf("read" in read ? read.read.tree : "")];
  const refOf = (framed: boolean, name: string) =>
    found.find(([ref, seen]) => ref.startsWith("f") === framed && seen.name === name)?.[0] ?? "";
  const scope = scopeOf(run);
  const choose = () =>
    actTab(reader, scope, { kind: "select", ref: refOf(false, "Country"), option: "Country 2" });
  const type = () =>
    actTab(reader, scope, { kind: "type", ref: refOf(true, "City"), text: "Oslo" });
  const kept = [await choose(), await type()];
  await loadInFrame(reader, `${run.page}?framed=2`);
  return { kept, anotherDocument: [await choose(), await type()] };
}

async function chooseIn(reader: PageReader, run: Run) {
  const pick = async (name: string, option: string) => (await listsOf(reader, run))(name, option);
  return {
    searched: await pick("City", "Dublin"),
    nothingFound: await pick("School", "Mars"),
    filteredAway: await pick("How did you hear about this job?", "Mars"),
    // The words typed leave one option of the two the list held.
    filteredDown: await pick("How did you hear about this job?", "friend"),
    long: await pick("Country", "Mars"),
    closedWhenEmpty: await pick("Office", "Mars"),
    // The list keeps the options it had until its site answers.
    slowKeptList: await pick("Office", "Oslo"),
    sameWordsAsAValue: await pick("State", "Georgia"),
    slowUntypedList: await pick("Notice period", "Two months"),
    slowOpenList: await pick("School", "Harbour College"),
    slowHiddenList: await pick("City", "Dublin, Ireland"),
    oneRead: await chooseFromOneRead(reader, run),
  };
}

export async function slowListsOfTab(run: Run): Promise<void> {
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
    const chosen = await chooseIn(reader, run);
    const values: unknown = await page.executeJavaScript(
      `["school", "city", "source", "country", "office", "state"].map((id) => document.getElementById(id).value).concat(document.getElementById("notice").textContent)`,
    );
    const framed = await typeInFrame(reader, run);
    writeFileSync(run.result, JSON.stringify({ ...chosen, values, framed }));
  } finally {
    await reader.close();
    window.destroy();
  }
}
