// The browser tools of ARCHITECTURE §4.4, so far the snapshot and moving between pages. A change
// here is the owner's to read line by line (AGENTS.md, rule 28).
import type { NavigateResult } from "@applycalm/browser-engine/navigate";
import type { Target } from "@applycalm/browser-engine/guard/navigate";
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

/** The three targets of §4.4, layer 1. The agent names one and never writes a page's address. */
const NavigateTarget = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("job-link") }),
  Schema.Struct({ kind: Schema.Literal("snapshot-link"), ref: Schema.String }),
  Schema.Struct({ kind: Schema.Literal("site-home"), address: Schema.String }),
]);

// The tab changes, so the tool is not read-only. Codex asks, and ApplyCalm allows its own server.
const BrowserNavigate = Tool.make("ac_browser_navigate", {
  description:
    "Open a page in the application's tab. The target is one of three kinds: job-link, the job link the person gave; snapshot-link with a ref, a link of the latest read, such as e12; or site-home with an address, a site's home address with no path on a host the application has named, such as https://orchard-lane.example above its careers page. ApplyCalm opens a link by its address and never clicks it. Read the page after it opens. Fails on a restricted site (LinkedIn, Indeed), on a ref the latest read does not show as a link, on a home address with a path or on a host no page of this application named, and on an address that answers with a file.",
  parameters: Schema.Struct({ target: NavigateTarget }),
  success: Schema.Struct({ address: Schema.String, title: Schema.String }),
  failure: ToolFailure,
  failureMode: "return",
})
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false);

export const BrowserToolkit = Toolkit.make(BrowserSnapshot, BrowserNavigate);

/** The tab of one run, which the tools read and move. */
export interface BrowserRun {
  readonly snapshot: () => Promise<SnapshotResult>;
  readonly navigate: (target: Target) => Promise<NavigateResult>;
}

const RESTRICTED =
  "The tab shows a restricted site, LinkedIn or Indeed, which ApplyCalm does not read or act on. Look for the employer's own page.";

const REFUSALS = {
  restricted_site: RESTRICTED,
  no_page: "The tab shows no page yet.",
  page_changed: "The page kept changing while it was read. Read it again.",
} as const;

const NAVIGATE_REFUSALS = {
  restricted_site: `${RESTRICTED} The tab stays on the page it was on.`,
  unknown_link:
    "The latest read shows no link with that ref. Read the page again and name a link from it.",
  not_web: "That link does not lead to a web page.",
  not_a_home_address:
    "A site's home address has a scheme and a host only, such as https://orchard-lane.example, with no path, query or port.",
  unnamed_host:
    "No page of this application named that host. Open the job link, or a link of a read that leads there.",
  download: "That address answers with a file to download, which ApplyCalm does not save yet.",
} as const;

/** The page that opened, or why none did, in words the agent can act on. */
function opened(result: NavigateResult) {
  if ("opened" in result) return Effect.succeed(result.opened);
  if ("refused" in result) return Effect.fail({ message: NAVIGATE_REFUSALS[result.refused] });
  return Effect.fail({ message: `The page did not open: ${result.failed}.` });
}

/** The handlers, on the tab of `run`. A read or a move that fails for any other reason is a defect. */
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
    ac_browser_navigate: ({ target }) =>
      Effect.flatMap(
        Effect.promise(() => run.navigate(target)),
        opened,
      ),
  });
