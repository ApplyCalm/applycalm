// The updates of tools the person started, and how each ended. The window owns them, as Settings
// can close and open again while an installer runs.
import { useEffect, useSyncExternalStore } from "react";
import type { ToolKey } from "../../../shared/providers.ts";
import type { ToolUpdated } from "../../../shared/tool-calls.ts";
import { isOut, type NewerView } from "./use-newer-tools.ts";

export type UpdateView =
  | { readonly kind: "updating"; /** The installer's newest line. */ readonly line: string }
  | ToolUpdated;

/** What the page says of one tool's versions, and the start of its update. */
export interface ToolNews {
  readonly newer: NewerView | undefined;
  readonly update: UpdateView | undefined;
  readonly onUpdate: () => void;
}

let views: ReadonlyMap<ToolKey, UpdateView> = new Map();
const listeners = new Set<() => void>();

function show(next: ReadonlyMap<ToolKey, UpdateView>) {
  views = next;
  for (const heard of listeners) heard();
}
const keep = (tool: ToolKey, view: UpdateView) => show(new Map(views).set(tool, view));

async function ending(tool: ToolKey): Promise<ToolUpdated> {
  try {
    return await window.applycalm.updateTool(tool);
  } catch {
    return { kind: "failed", reason: "" };
  }
}

/** Updates `tool`, unless its update runs, and ends once the page says how it went. */
async function startUpdate(tool: ToolKey): Promise<void> {
  if (views.get(tool)?.kind === "updating") return;
  keep(tool, { kind: "updating", line: "" });
  const deaf = window.applycalm.onToolUpdating((heard) => {
    if (heard.tool === tool) keep(tool, { kind: "updating", line: heard.line });
  });
  const end = await ending(tool);
  deaf();
  keep(tool, end);
}

function subscribe(heard: () => void) {
  listeners.add(heard);
  return () => listeners.delete(heard);
}

/** The news of each row, and `checkAgain` once an update of one ended. */
export function useToolNews(
  tools: readonly ToolKey[],
  newer: ReadonlyMap<ToolKey, NewerView>,
  checkAgain: () => void,
): ReadonlyMap<ToolKey, ToolNews> {
  const updates = useSyncExternalStore(subscribe, () => views);
  // How one ended is news for the visit that saw it alone.
  useEffect(
    () => () => show(new Map([...views].filter(([, { kind }]) => kind === "updating"))),
    [],
  );
  return new Map(
    tools.map((tool) => {
      const onUpdate = () => void startUpdate(tool).then(checkAgain);
      return [tool, { newer: newer.get(tool), update: updates.get(tool), onUpdate }];
    }),
  );
}

/** What the page says of a tool: its update, a newer version, or the check for one. */
export function newsKind(news: ToolNews | undefined) {
  if (news === undefined) return undefined;
  const { newer, update } = news;
  if (update?.kind === "updating") return "updating";
  const out = isOut(newer);
  // A version that came out after the update is news again.
  if (update?.kind === "updated" && (!out || newer.version === update.version)) return "updated";
  return out ? "out" : newer;
}
