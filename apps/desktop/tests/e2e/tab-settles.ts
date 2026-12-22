// What tab-host.ts runs for settles.e2e.ts: reads a page that takes no press for a moment after
// each scroll, right after it opens at its form and right after each act that scrolls it.
import { writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { actTab } from "@applycalm/browser-engine/act";
import { elementLinesOf } from "@applycalm/browser-engine/elements";
import { navigateTab } from "@applycalm/browser-engine/navigate";
import { type PageReader, pageReaderFor } from "@applycalm/browser-engine/snapshot";
import { openTab } from "@applycalm/browser-engine/tab";
import { BrowserWindow } from "electron";

const SIZE = { width: 1000, height: 800 };
const CONTROLS = ["link", "textbox", "button"];

interface Run {
  readonly page: string;
  readonly result: string;
}

/** Each control the read shows, with whether the agent can act on it, and its line's own text. */
async function controlsOf(reader: PageReader) {
  const read = await reader.snapshot();
  if (!("read" in read)) throw new Error(`The page was not read: ${read.refused}`);
  const lines = read.read.tree.split("\n");
  return elementLinesOf(read.read.tree)
    .filter(({ seen }) => CONTROLS.includes(seen.role))
    .map(({ index, ref, seen }) => ({
      ref,
      name: seen.name,
      text:
        /\]: (.*)$|": (.*)$/
          .exec(lines[index] ?? "")
          ?.slice(1)
          .join("") ?? "",
    }));
}

/** Three reads in a row, as the scroll an act causes can reach the page after the first. */
async function readsOf(reader: PageReader): Promise<string[]> {
  const reads: string[] = [];
  for (let at = 0; at < 3; at += 1) {
    const controls = await controlsOf(reader);
    reads.push(
      controls
        .map(({ ref, name, text }) => `${name}${ref === undefined ? " (no ref)" : ""}: ${text}`)
        .join(", "),
    );
  }
  return reads;
}

async function settlesIn(reader: PageReader, run: Run) {
  const scope = {
    folder: dirname(run.result),
    confirmedSites: [run.page],
    ended: new AbortController().signal,
  };
  const opened = await readsOf(reader);
  const first = await controlsOf(reader);
  const type = (name: string, text: string) =>
    actTab(reader, scope, {
      kind: "type",
      ref: first.find((one) => one.name === name)?.ref ?? "",
      text,
    });
  const typed = [await type("Full name", "Rana Haddad"), await readsOf(reader)];
  const salary = await type("Salary", "4000");
  await reader.snapshot();
  // The page keeps the person out for good now, so no ref of an earlier read may reach behind it.
  return { opened, typed, salary, kept: await readsOf(reader), behind: await type("City", "Oslo") };
}

export async function settlesOfTab(run: Run): Promise<void> {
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
  try {
    await navigateTab(page, reader, `${run.page}#apply`, { kind: "job-link" });
    const seen = await settlesIn(reader, run);
    const city: unknown = await page.executeJavaScript(
      `document.querySelectorAll("input")[1].value`,
    );
    writeFileSync(run.result, JSON.stringify({ ...seen, city }));
  } finally {
    await reader.close();
    window.destroy();
  }
}
