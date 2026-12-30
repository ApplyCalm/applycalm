// The updates of tools the person started, and how each ended. The window owns them, as Settings
// can close and open again while an installer runs.
import { useEffect, useEffectEvent, useRef, useSyncExternalStore } from "react";
import { providerOfKey, type ToolKey } from "../../../shared/providers.ts";
import type { NewerTool, ShownTool, ToolUpdated } from "../../../shared/tool-calls.ts";
import { isOut, type NewerView } from "./use-newer-tools.ts";

export type UpdateView =
  | { readonly kind: "updating"; /** The installer's newest line. */ readonly line: string }
  | ToolUpdated;

/** An update the person started, with the version they had and what the page offered. */
interface Started {
  readonly view: UpdateView;
  readonly had: string;
  readonly offer: NewerTool;
  /** The path that was saved for the tool, as another one is another installation. */
  readonly saved: string;
}

/** A tool as its row shows it, with the path saved for it, or for its provider where it has none. */
export interface RowTool extends ShownTool {
  readonly saved: string;
}

/** What the page says of one tool's versions, and what its buttons do. */
export interface ToolNews {
  readonly newer: NewerView | undefined;
  /** The version on the computer, or the last one read of a tool that no longer says it. */
  readonly had: string;
  readonly update: UpdateView | undefined;
  /** Another tool's update runs, and this one is queued behind it. */
  readonly waits: boolean;
  /** An update of this provider's tool runs or waits, from this setup or another. */
  readonly replaces: boolean;
  readonly onUpdate: () => void;
  readonly onCheck: () => void;
}

let started: ReadonlyMap<ToolKey, Started> = new Map();
const listeners = new Set<() => void>();

function show(next: ReadonlyMap<ToolKey, Started>) {
  started = next;
  for (const heard of listeners) heard();
}

async function ending(tool: ToolKey, version: string): Promise<ToolUpdated> {
  try {
    return await window.applycalm.updateTool({ tool, version });
  } catch {
    return { kind: "failed", reason: "" };
  }
}

/** Updates `tool` to what the page offers, unless its update runs. */
async function startUpdate(tool: ToolKey, by: Omit<Started, "view">): Promise<void> {
  if (started.get(tool)?.view.kind === "updating") return;
  const keep = (view: UpdateView) => show(new Map(started).set(tool, { ...by, view }));
  // A new update goes to the end, as the one that started first is the one that runs.
  show(new Map([...started].filter(([other]) => other !== tool)));
  keep({ kind: "updating", line: "" });
  const deaf = window.applycalm.onToolUpdating((heard) => {
    if (heard.tool === tool) keep({ kind: "updating", line: heard.line });
  });
  const end = await ending(tool, by.offer.version);
  deaf();
  keep(end);
}

function subscribe(heard: () => void) {
  listeners.add(heard);
  return () => listeners.delete(heard);
}

/** The news of `one`, whose page read `newer`, and which the person started to update as `last`. */
function newsOf(
  { version, saved }: RowTool,
  newer: NewerView | undefined,
  last: Started | undefined,
) {
  const changed = version !== "" && version !== last?.had && last?.view.kind !== "updated";
  // Another version or installation came since, so what the last update said is over.
  const over = last?.view.kind !== "updating" && (changed || saved !== last?.saved);
  if (last === undefined || over) return { newer, had: version, update: undefined };
  // The check after a failed update can find a broken tool or no answer, and its row stays.
  const offered = isOut(newer) || last.view.kind === "updated" ? newer : last.offer;
  return { newer: offered, had: version === "" ? last.had : version, update: last.view };
}

/** The news of each of the `tools`, and `checkAgain` once an update of one ended. */
export function useToolNews(
  tools: readonly RowTool[],
  newer: ReadonlyMap<ToolKey, NewerView>,
  checkAgain: () => void,
): ReadonlyMap<ToolKey, ToolNews> {
  const updates = useSyncExternalStore(subscribe, () => started);
  // How one ended is news until Settings closes.
  useEffect(
    () => () => show(new Map([...started].filter(([, { view }]) => view.kind === "updating"))),
    [],
  );
  const onCheck = useEffectEvent(checkAgain);
  const before = useRef(updates);
  // Whichever page shows as an update ends checks again, not the one that started it.
  useEffect(() => {
    const ended = [...before.current].some(
      ([tool, { view }]) => view.kind === "updating" && updates.get(tool)?.view.kind !== "updating",
    );
    before.current = updates;
    if (ended) onCheck();
  }, [updates]);
  const [runs] = [...updates].find(([, { view }]) => view.kind === "updating") ?? [];
  return new Map(
    tools.map((one) => {
      const { tool } = one;
      const news = newsOf(one, newer.get(tool), updates.get(tool));
      const onUpdate = () => {
        if (!isOut(news.newer)) return;
        void startUpdate(tool, { had: news.had, offer: news.newer, saved: one.saved });
      };
      const replaces = [...updates].some(
        ([other, { view }]) =>
          view.kind === "updating" && providerOfKey(other) === providerOfKey(tool),
      );
      const waits = news.update?.kind === "updating" && runs !== tool;
      return [tool, { ...news, waits, replaces, onUpdate, onCheck: checkAgain }];
    }),
  );
}

/** What the page says of a tool: its update, a newer version, or the check for one. */
export function newsKind(news: ToolNews | undefined) {
  if (news === undefined) return undefined;
  const { newer, update } = news;
  if (update?.kind === "updating") return news.waits ? "waiting" : "updating";
  const out = isOut(newer);
  // A version that came out after the update is news again.
  if (update?.kind === "updated" && (!out || newer.version === update.version)) return "updated";
  return out ? "out" : newer;
}
