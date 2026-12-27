// The person's close of the page in a first tab, which the agent works in and which stays, empty,
// once its page is gone (DESIGN.md, the browser pane).
import { Schema } from "effect";
import { TabIdSchema } from "./browser.ts";

/** What keeps a page open: the agent at work on it, or a form there that waits for Send it. */
const PageKeptSchema = Schema.Literals(["working", "held"]);
export type PageKept = typeof PageKeptSchema.Type;
export const parsePageKept = Schema.decodeUnknownSync(Schema.NullOr(PageKeptSchema));

export const ClosePageSchema = Schema.Struct({
  tab: TabIdSchema,
  /** Whether the person said yes to losing what was filled in or typed there. */
  sure: Schema.Boolean,
});
export type ClosePage = typeof ClosePageSchema.Type;

/**
 * How the press ended. "asks" waits for the person's yes, and "sending" says that a form they sent
 * from the page has no answer yet.
 */
const PageClosedSchema = Schema.Union([
  Schema.Literals(["closed", "asks", "sending"]),
  PageKeptSchema,
]);
export type PageClosed = typeof PageClosedSchema.Type;
export const parsePageClosed = Schema.decodeUnknownSync(PageClosedSchema);

/** The IPC channels of that close. bridge.ts holds the others. */
export const PAGE_CLOSE_CHANNELS = {
  kept: "browser:page-kept",
  close: "browser:close-page",
} as const;

/** The page's calls for it, beside the others of the bridge. */
export interface PageCloseBridge {
  /** What keeps the page of the first tab `tab` open now, or null while the person may close it. */
  readonly getPageKept: (tab: number) => Promise<PageKept | null>;
  /** Closes that page. A tab that is no longer on show counts as closed. */
  readonly closePage: (close: ClosePage) => Promise<PageClosed>;
}
