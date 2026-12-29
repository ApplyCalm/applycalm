// Opens the small pages of labelled-cases.html for tab-labelled-cases.ts and tab-unlabelled.ts, reads
// the controls they hide and ticks one.
import { dirname } from "node:path";
import { actTab } from "@applycalm/browser-engine/act";
import { elementLinesOf } from "@applycalm/browser-engine/elements";
import { navigateTab } from "@applycalm/browser-engine/navigate";
import type { PageReader } from "@applycalm/browser-engine/snapshot";
import type { WebContents } from "electron";
import { hiddenIn, treeOf } from "./tab-labelled.ts";

export interface Run {
  readonly page: string;
  readonly result: string;
}

export interface Case {
  readonly page: WebContents;
  readonly reader: PageReader;
  readonly run: Run;
  readonly told: Told;
  /** How many forms the tab stopped. */
  readonly forms: { held: number };
}

/** What the engine told the browser through the tab's debugger. */
interface Told {
  /** The objects of the page it holds, by their ids. */
  readonly holds: ReadonlySet<string>;
  /** Each time it asked to hear of a file dialog, or no longer to. */
  readonly choosers: readonly unknown[];
  readonly count: () => number;
}

const at = (value: unknown, ...path: readonly string[]): unknown =>
  path.reduce(
    (from: unknown, key) =>
      typeof from === "object" && from !== null ? Reflect.get(from, key) : undefined,
    value,
  );

/** Notes what goes to the debugger of `page`, and passes each command on as it came. */
export function toldTo(page: WebContents): Told {
  const holds = new Set<string>();
  const choosers: unknown[] = [];
  let count = 0;
  const debuggee = page.debugger;
  const send = debuggee.sendCommand.bind(debuggee);
  debuggee.sendCommand = async (method, params, session) => {
    count += 1;
    if (method === "Page.setInterceptFileChooserDialog") choosers.push(at(params, "enabled"));
    const given: unknown = await send(method, params, session);
    // Playwright keeps the error of a page's own code until the page goes.
    const failed = at(given, "exceptionDetails") !== undefined;
    const id = failed ? undefined : at(given, "result", "objectId");
    if (typeof id === "string") holds.add(id);
    if (method === "Runtime.releaseObject") holds.delete(String(at(params, "objectId")));
    return given;
  };
  return { holds, choosers, count: () => count };
}

export const open = ({ page, reader, run }: Case, name: string, more = "") =>
  navigateTab(page, reader, `${run.page}?case=${name}${more}`, { kind: "job-link" });

/** The hidden controls the page `name` shows, each with its groups. */
export async function hiddenOf(on: Case, name: string, more?: string) {
  await open(on, name, more);
  return hiddenIn(await treeOf(on.reader));
}

export const scopeOf = ({ run }: Case) => ({
  folder: dirname(run.result),
  confirmedSites: [run.page],
  ended: new AbortController().signal,
});

export interface Tick {
  readonly name: string;
  readonly checked?: boolean;
  readonly mayDrive?: () => void;
  readonly taken?: AbortSignal;
}

/** Ticks the hidden control `name`, by the ref `tree` gives it. */
export async function tickIn(on: Case, tree: string, asked: string | Tick) {
  const { name, checked = true, ...hands } = typeof asked === "string" ? { name: asked } : asked;
  const scope = { ...scopeOf(on), ...hands };
  const line = elementLinesOf(tree).find(
    ({ ref, seen }) => seen.name === name && ref?.at(0) === "h",
  );
  return actTab(on.reader, scope, { kind: "check", ref: line?.ref ?? "", checked });
}
