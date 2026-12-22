// The refs of the agent's read once ApplyCalm's own check of one element has made Playwright forget
// them: it finds a ref in its latest snapshot alone (Playwright 1.66). The reader then reads the page
// again and keeps the refs that still name what the agent saw. A change here is the owner's to read
// line by line (AGENTS.md, rule 28).
import { isDeepStrictEqual } from "node:util";
import type { WebContents } from "electron";
import type { Seen } from "./elements.ts";

const lost = new WeakSet<WebContents>();

/** Notes that Playwright forgot the refs of the last read of `page`. */
export function loseRefs(page: WebContents): void {
  lost.add(page);
}

/** Whether the refs of the last read of `page` were lost since this was last asked. */
export function refsLost(page: WebContents): boolean {
  return lost.delete(page);
}

/**
 * The elements of `read` that `now`, a later read of the same page, shows with the same ref, role,
 * name, groups and words beside. A new document numbers its elements anew, so once a frame has
 * another one, `framesStayed` is false and no ref in a frame is kept.
 */
export function stillShown(
  read: ReadonlyMap<string, Seen>,
  now: ReadonlyMap<string, Seen>,
  framesStayed: boolean,
): ReadonlyMap<string, Seen> {
  return new Map(
    [...read].filter(
      ([ref, seen]) =>
        (framesStayed || !ref.startsWith("f")) && isDeepStrictEqual(now.get(ref), seen),
    ),
  );
}
