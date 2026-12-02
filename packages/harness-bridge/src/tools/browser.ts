// The browser tools of ARCHITECTURE §4.4, so far the snapshot. A change here is the owner's to
// read line by line (AGENTS.md, rule 28).
import type { SnapshotResult } from "@applycalm/browser-engine/snapshot";
import { Effect, Schema } from "effect";
import { Tool, Toolkit } from "effect/ai";

/** Why the tool could not read the page, in words the agent can act on. */
const ToolFailure = Schema.Struct({ message: Schema.String });

const BrowserSnapshot = Tool.make("ac_browser_snapshot", {
  description:
    "Read the page the application's tab shows, as an accessibility tree: one line per element, with its role, its name and a ref, such as e12, or f1e3 for an element in a frame. A frame from a restricted site shows as one line and is not read. Read again after the page changes. Fails on a restricted site (LinkedIn, Indeed), when the tab shows no page, and when the page keeps changing while it is read.",
  parameters: Tool.EmptyParams,
  success: Schema.Struct({ address: Schema.String, title: Schema.String, tree: Schema.String }),
  failure: ToolFailure,
  failureMode: "return",
})
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false);

export const BrowserToolkit = Toolkit.make(BrowserSnapshot);

/** The tab of one run, which the tools read. */
export interface BrowserRun {
  readonly snapshot: () => Promise<SnapshotResult>;
}

const REFUSALS = {
  restricted_site:
    "The tab shows a restricted site, LinkedIn or Indeed, which ApplyCalm does not read or act on. Look for the employer's own page.",
  no_page: "The tab shows no page yet.",
  page_changed: "The page kept changing while it was read. Read it again.",
} as const;

/** The handlers, on the tab of `run`. A read that fails for any other reason is a defect. */
export const browserHandlers = (run: BrowserRun) =>
  BrowserToolkit.toLayer({
    ac_browser_snapshot: () =>
      Effect.flatMap(
        Effect.promise(() => run.snapshot()),
        (result) =>
          "read" in result
            ? Effect.succeed(result.read)
            : Effect.fail({ message: REFUSALS[result.refused] }),
      ),
  });
