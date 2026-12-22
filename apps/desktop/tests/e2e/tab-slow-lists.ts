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

async function chooseIn(reader: PageReader, run: Run) {
  const pick = async (name: string, option: string) => {
    const read = await reader.snapshot();
    const tree = "read" in read ? read.read.tree : "";
    const found = [...elementsOf(tree)].find(
      ([, seen]) => seen.role === "combobox" && seen.name === name,
    );
    const scope = {
      folder: dirname(run.result),
      confirmedSites: [run.page],
      ended: new AbortController().signal,
      playbookFor: () => TESTED,
    };
    return actTab(reader, scope, { kind: "select", ref: found?.[0] ?? "", option });
  };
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
    writeFileSync(run.result, JSON.stringify({ ...chosen, values }));
  } finally {
    await reader.close();
    window.destroy();
  }
}
