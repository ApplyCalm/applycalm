// The question of the look for jobs that waits for the person's yes to its provider
// (ARCHITECTURE §6.6). One waits at a time, and what it holds goes with it.
import { ASKS, lookOf } from "@applycalm/core/job-looks";
import type { FindFlowOptions } from "./find-flow.ts";
import type { Asked, Rest } from "./find-steps.ts";

export function openQuestion({
  workspace,
  changed,
}: Pick<FindFlowOptions, "workspace" | "changed">) {
  let waits: (Asked & { readonly search: number }) | undefined;
  /** Lets go of what the look holds, as nobody goes on with it. */
  const drops = () => {
    waits?.lets?.();
    waits = undefined;
  };
  return {
    drops,
    keeps: (asked: Asked, search: number) => {
      waits = { ...asked, search };
    },
    /** Makes way for `rest`, which goes on with what it holds where the question is its own. */
    goesOn: (rest: Rest) => {
      if (waits?.rest === rest) waits = undefined;
      drops();
    },
    /** What `search` asks, if the question is its own. */
    of: (search: number) => (waits?.search === search ? waits : undefined),
    /** Whether the look of another search waits for a yes. */
    isElse: (search: number) => waits !== undefined && waits.search !== search,
    /** Lets go of a question the workspace took back, as a look that read nothing does. */
    lapses: async () => {
      if (waits === undefined) return;
      const { problem } = await workspace(lookOf(waits.search));
      if (problem === ASKS) return;
      drops();
      changed();
    },
  };
}
