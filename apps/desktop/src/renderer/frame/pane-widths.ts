// The panes' widths (DESIGN.md, Panes), taken the way T3 Code's sidebar and right panel take theirs
// (threadSidebarWidth.ts, usePreviewPanelInlineSize.ts). The browser holds the place T3 Code gives
// its chat column, so each drag leaves it room for a form.
import { Option, Schema } from "effect";

export const SIDEBAR = { min: 208, start: 248 } as const;
export const AGENT = { min: 360, start: 400, max: 520 } as const;
/** The least of the window the browser keeps beside the panes. */
const BROWSER_MIN = 480;
/** T3 Code's: a release under a quarter of the minimum hides the sidebar. */
const HIDES_UNDER = SIDEBAR.min / 4;
/** T3 Code's: the restore handle dragged this far brings the sidebar back at the dragged width. */
const RESTORES_FROM = 48;

const clamp = (width: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, width));

/** The widest the sidebar goes in a window this wide, never under its minimum. */
export const sidebarMax = (window: number): number =>
  Math.max(SIDEBAR.min, window - AGENT.min - BROWSER_MIN);

/** The sidebar's width in a window this wide, from the width kept, or 248 when none is. */
export const sidebarWidth = (kept: number | undefined, window: number): number =>
  clamp(kept ?? SIDEBAR.start, SIDEBAR.min, sidebarMax(window));

/** The widest the agent pane goes in a row this wide, beside the browser. */
export const agentMax = (row: number): number =>
  Math.max(AGENT.min, Math.min(AGENT.max, row - BROWSER_MIN));

/** The window width of the `wide` breakpoint (styles.css), under which the sidebar hides. */
const WIDE = 1200;

/**
 * The agent pane's width in a row this wide, from the width kept. Until one is kept it is 400, and
 * 360 in a window under the wide breakpoint, as DESIGN.md draws the smallest window.
 */
export const agentWidth = (kept: number | undefined, row: number, window: number): number =>
  clamp(kept ?? (window >= WIDE ? AGENT.start : AGENT.min), AGENT.min, agentMax(row));

/** How far a drag moved an end edge outward, which is to the left in Arabic. */
export const outward = (from: number, to: number, rtl: boolean): number =>
  rtl ? from - to : to - from;

/** Whether a sidebar let go at this width, before any limit, hides. */
export const hidesOnRelease = (raw: number): boolean => raw < HIDES_UNDER;

/** Whether the restore handle let go this far out brings the sidebar back. */
export const restoresOnRelease = (raw: number): boolean => raw >= RESTORES_FROM;

const parseWidth = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Finite));
const parseOpen = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Boolean));

const parseFolded = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Array(Schema.String)));

/** The folders kept folded in the page's storage, or none when what is kept is no list. */
export const keptFolded = (text: string | null): readonly string[] =>
  Option.getOrElse(parseFolded(text), () => []);

/** A width kept in the page's storage, or none when nothing is kept or what is kept is no width. */
export const keptWidth = (text: string | null): number | undefined =>
  Option.getOrUndefined(parseWidth(text));

/** Whether the sidebar shows: it does unless it was kept hidden. */
export const keptOpen = (text: string | null): boolean =>
  Option.getOrElse(parseOpen(text), () => true);
