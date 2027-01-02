// The built-in browser's messages between the page and the main process.
import { Schema } from "effect";

// No screen is 100,000 pixels across, so a larger value is a mistake or an attack.
const Pixels = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 100_000 }));

/** Where the page's browser pane holds the tab, in the window's own pixels. */
export const BoundsSchema = Schema.Struct({
  x: Pixels,
  y: Pixels,
  width: Pixels,
  height: Pixels,
});

/** Bounds to show the tab at, or null when no browser pane is on screen. */
export const PlaceSchema = Schema.NullOr(BoundsSchema);

/** What the person typed in the address field. Browsers refuse addresses past this length. */
export const AddressTextSchema = Schema.String.check(Schema.isMaxLength(2048));

/** A tab's place in the strip. No person keeps a hundred tabs, so a larger one is a mistake. */
export const TabIndexSchema = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 99 }));

/** A tab's own page, by the number Electron counts it with, from 1. */
export const TabIdSchema = Schema.Int.check(Schema.isGreaterThanOrEqualTo(1));

/** The look of a tab's pages: the app's own appearance, or Light or Dark for that tab alone. */
export const LookSchema = Schema.Literals(["system", "light", "dark"]);

/** What the page shows of the tabs: the tab on show, and the name of each. */
export const TabStateSchema = Schema.Struct({
  address: Schema.String,
  title: Schema.String,
  canGoBack: Schema.Boolean,
  canGoForward: Schema.Boolean,
  loading: Schema.Boolean,
  /** Why the last page did not open, as Chromium names it. */
  failed: Schema.optionalKey(Schema.String),
  /** Set while the page crashed and has not loaded again. */
  crashed: Schema.optionalKey(Schema.Literal(true)),
  /** Every tab, the agent's first, then those its pages opened (ARCHITECTURE §4.5). */
  tabs: Schema.Array(
    Schema.Struct({
      id: TabIdSchema,
      title: Schema.String,
      address: Schema.String,
      /** Which page it shows, by how many it showed (page-close.ts). */
      visit: Schema.Int,
    }),
  ),
  /** The tab on show, by its place in `tabs`. */
  shown: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  /** The look of the tab on show. */
  look: LookSchema,
  /** Set while the first tab is empty since the person closed its page (page-close.ts). */
  emptied: Schema.optionalKey(Schema.Literal(true)),
  /** Set while no more tabs fit, so the person closes one before they open another. */
  full: Schema.optionalKey(Schema.Literal(true)),
  /** How often a press in a page opened nothing, as no more tabs fit. */
  turnedAway: Schema.optionalKey(Schema.Int.check(Schema.isGreaterThanOrEqualTo(1))),
});

/**
 * Names the page on show, so a picture of another is never taken for it. Each application's tabs
 * begin at the first place, so two of them can show one address at the same place, and a page that
 * loads again keeps its address.
 */
export const pageOnShow = ({ tabs, shown, address }: typeof TabStateSchema.Type): string =>
  `${tabs[shown]?.id ?? 0} ${tabs[shown]?.visit ?? 0} ${address}`;

/** The longest phrase a find bar takes, as T3 Code's. */
export const LONGEST_PHRASE = 200;

/** What the find bar asks of the page on show: words to look for, or a step to another match. */
export const PageAskSchema = Schema.Struct({
  text: Schema.String.check(Schema.isMaxLength(LONGEST_PHRASE)),
  forward: Schema.Boolean,
  /** The words are new, so the search starts again. */
  fresh: Schema.Boolean,
});

const Count = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0));

/** What the find bar hears: the shortcut pressed in the page, a search's outcome, or its end. */
export const PageFindEventSchema = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("asked") }),
  Schema.Struct({ kind: Schema.Literal("found"), text: Schema.String, at: Count, of: Count }),
  Schema.Struct({ kind: Schema.Literal("closed") }),
]);

export type PageAsk = typeof PageAskSchema.Type;
export type PageFindEvent = typeof PageFindEventSchema.Type;
/** A shortcut of the app's pressed in the browser's page (main/page-keys.ts). */
export const PageKeySchema = Schema.Struct({
  key: Schema.String,
  code: Schema.String,
  metaKey: Schema.Boolean,
  ctrlKey: Schema.Boolean,
  altKey: Schema.Boolean,
  shiftKey: Schema.Boolean,
});

export type Bounds = typeof BoundsSchema.Type;
export type TabState = typeof TabStateSchema.Type;
export type Look = typeof LookSchema.Type;

export const parseTabState = Schema.decodeUnknownSync(TabStateSchema);

export const parsePageFindEvent = Schema.decodeUnknownSync(PageFindEventSchema);
export const parsePageKey = Schema.decodeUnknownSync(PageKeySchema);

/** A picture of the page on show, a PNG in base64, or null when the tab has none to give. */
export const parsePicture = Schema.decodeUnknownSync(Schema.NullOr(Schema.String));

/**
 * The page measures in its own pixels, which the window's zoom scales, and the tab is placed in
 * the window's pixels.
 */
export const toWindowPixels = (bounds: Bounds, zoom: number): Bounds => ({
  x: Math.round(bounds.x * zoom),
  y: Math.round(bounds.y * zoom),
  width: Math.round(bounds.width * zoom),
  height: Math.round(bounds.height * zoom),
});

/** The width of the `wide` breakpoint (styles.css), under which the sidebar opens over the panes. */
export const WIDE = 1200;
