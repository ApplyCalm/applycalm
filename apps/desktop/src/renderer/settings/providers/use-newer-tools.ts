// The newer versions that are out of the tools the page shows, each asked for on its own.
import { useEffect, useEffectEvent, useMemo, useState } from "react";
import type { ToolKey } from "../../../shared/providers.ts";
import type { NewerAnswer, NewerTool, ShownTool } from "../../../shared/tool-calls.ts";

interface PagedTool extends ShownTool {
  /** Its program, as another one of the same version can have another installer. */
  readonly path: string | null;
}

/** What the page says of a tool's newest version. "asking" stands for a new try after a failed one. */
export type NewerView = NewerAnswer | "asking";

/** Whether `view` says that a newer version is out. */
export const isOut = (view: NewerView | undefined): view is NewerTool => typeof view === "object";

interface Turn {
  readonly round: number | undefined;
  readonly visible: boolean;
  /** The tools asked for so far, as each one's own check can end at another time. */
  readonly asked: Set<string>;
}

interface Told {
  readonly newer: NewerAnswer | null;
  readonly turn: Turn;
}

const nameOf = ({ tool, version, path }: PagedTool) => `${tool} ${version} ${path ?? ""}`;

/**
 * Asks for each of the `tools` once while `visible`, and again with each new `round`. An answer is
 * of one version of one program, so an updated tool loses its row at once.
 */
export function useNewerTools(
  tools: readonly PagedTool[],
  visible: boolean,
  round: number | undefined,
): ReadonlyMap<ToolKey, NewerView> {
  const [answers, keep] = useState<ReadonlyMap<string, Told>>(new Map());
  const wanted = tools.filter(({ version, path }) => version !== "" && path !== null);
  const names = wanted.map(nameOf).join("\n");
  const turn = useMemo((): Turn => ({ round, visible, asked: new Set() }), [round, visible]);
  const askNew = useEffectEvent((now: Turn) => {
    for (const one of wanted) {
      const name = nameOf(one);
      if (now.asked.has(name)) continue;
      now.asked.add(name);
      const tell = (newer: NewerAnswer | null) =>
        keep((before) => new Map(before).set(name, { newer, turn: now }));
      // Its setup can be removed meanwhile, and its row goes too.
      window.applycalm
        .newerTool({ tool: one.tool, version: one.version })
        .then(tell, () => tell(null));
    }
  });
  useEffect(() => {
    if (turn.visible && names !== "") askNew(turn);
  }, [turn, names]);
  return new Map(
    wanted.flatMap((one) => {
      const told = answers.get(nameOf(one));
      if (!told?.newer) return [];
      const again = told.newer === "failed" && told.turn !== turn;
      return [[one.tool, again ? "asking" : told.newer] as const];
    }),
  );
}
