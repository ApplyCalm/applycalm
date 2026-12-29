// What tab-host.ts runs for the tests that only take acts on a page: each act of steps.json by the
// element's role and name, each on a read of its own, what the page then holds as its answers, and
// what a last read shows of it.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { actTab } from "@applycalm/browser-engine/act";
import { elementsOf, type Seen } from "@applycalm/browser-engine/elements";
import { navigateTab } from "@applycalm/browser-engine/navigate";
import { pageReaderFor } from "@applycalm/browser-engine/snapshot";
import { openTab } from "@applycalm/browser-engine/tab";
import { BrowserWindow } from "electron";
import { stepsIn } from "./tab-acts-file.ts";

const SIZE = { width: 1000, height: 800 };

/** The name of an element, or for a list with none the words inside it or else beside it. */
const nameOf = ({ name, inside, beside = "" }: Seen) =>
  name === "" && inside !== undefined ? (inside[0] ?? beside) : name;

/** Whether a step means `seen` by `name`, which may be the words beside a list with no name. */
const meant = (seen: Seen, name: string) =>
  nameOf(seen) === name || (seen.name === "" && name !== "" && seen.beside === name);

export async function actsOfTab(run: { page: string; result: string }): Promise<void> {
  const folder = dirname(run.result);
  const steps = stepsIn(readFileSync(join(folder, "steps.json"), "utf8"));
  const window = new BrowserWindow({
    show: false,
    ...SIZE,
    webPreferences: { backgroundThrottling: false },
  });
  const { page, place } = openTab(window, {
    onState: () => undefined,
    downloads: () => undefined,
    personDrives: () => false,
    agentHas: () => true,
    noMoreBoxes: () => "",
    forms: { takes: () => false, held: () => undefined, ended: () => undefined },
  });
  place({ x: 0, y: 0, ...SIZE });
  const reader = pageReaderFor(page);
  const scope = { folder, confirmedSites: [run.page], ended: new AbortController().signal };
  try {
    await navigateTab(page, reader, run.page, { kind: "job-link" });
    const answers = [];
    for (const { role, name, ...act } of steps) {
      const read = await reader.snapshot();
      const found = [...elementsOf("read" in read ? read.read.tree : "")];
      const ref = found.find(([, seen]) => seen.role === role && meant(seen, name))?.[0] ?? "";
      answers.push(await actTab(reader, scope, { ...act, ref }));
    }
    const kept: unknown = await page.executeJavaScript("window.kept()");
    const last = await reader.snapshot();
    const tree = "read" in last ? last.read.tree : "";
    writeFileSync(run.result, JSON.stringify({ answers, kept, tree }));
  } finally {
    await reader.close();
    window.destroy();
  }
}
