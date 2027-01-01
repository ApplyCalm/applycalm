// The person's close of a page in the browser. Its tab goes with it, except the first one, which the
// agent works in and which stays, empty (DESIGN.md, the browser pane).
import { Schema } from "effect";
import { TabIdSchema } from "./browser.ts";

/**
 * What keeps a page open: the agent at work on its application, a form there that waits for Send it,
 * or one the person sent from it that its site has not answered yet.
 */
export const PageKeptSchema = Schema.Literals(["working", "held", "sending"]);
export type PageKept = typeof PageKeptSchema.Type;
const KeptTabSchema = Schema.Struct({ tab: TabIdSchema, why: PageKeptSchema });
export type KeptTab = typeof KeptTabSchema.Type;
export const parsePagesKept = Schema.decodeUnknownSync(Schema.Array(KeptTabSchema));

export const ClosePageSchema = Schema.Struct({
  tab: TabIdSchema,
  /** The page the person said yes to losing, by its `visit` (browser.ts), or null before a yes. */
  yesTo: Schema.NullOr(Schema.Int),
});
export type ClosePage = typeof ClosePageSchema.Type;

/**
 * How the press ended. "asks" waits for the person's yes, as a form may be started on the page, and
 * "moved" closed nothing, since the tab shows another page than the one they said yes to.
 */
const PageClosedSchema = Schema.Union([
  Schema.Literals(["closed", "moved"]),
  Schema.Struct({ asks: Schema.Int }),
  PageKeptSchema,
]);
export type PageClosed = typeof PageClosedSchema.Type;
export const parsePageClosed = Schema.decodeUnknownSync(PageClosedSchema);

/** The IPC channels of that close. bridge.ts holds the others. */
export const PAGE_CLOSE_CHANNELS = {
  kept: "browser:pages-kept",
  close: "browser:close-page",
  answered: "browser:page-answered",
} as const;

/** The page's calls for it, beside the others of the bridge. */
export interface PageCloseBridge {
  /** The tabs on show whose page something keeps open now. The person may close any other. */
  readonly getPagesKept: () => Promise<readonly KeptTab[]>;
  /** Closes the page of a tab. A tab that is no longer on show counts as closed. */
  readonly closePage: (close: ClosePage) => Promise<PageClosed>;
  /** Runs `listener` as a site answered a form, which may have kept its page open. */
  readonly onPageAnswered: (listener: () => void) => () => void;
}
