// The phone's design tokens: the desktop's colours in light and dark (packages/ui/src/styles.css),
// and sizes for a screen held in the hand. The type is the phone's own.
import type { CompanyColour } from "../company-colour.ts";

const LIGHT = {
  /** The ground of every screen, and the one of an option inside a card. */
  sunken: "#f5f5f6",
  /** A card on it. */
  raised: "#ffffff",
  ink: "#18181b",
  inkMuted: "#55555e",
  line: "#e4e4e7",
  /** A pressed row, the chosen part of a control and the ground of a quiet mark. */
  lit: "#e8e8eb",
  lineStrong: "#80808a",
  link: "#1a60db",
  /** The main button, and what is on or chosen. */
  action: "#1d61e8",
  onAction: "#ffffff",
  /** The count on a tab. */
  stop: "#cd2644",
  attention: "#9f6000",
  ready: "#0b6a70",
  success: "#0f6e3f",
  danger: "#be123c",
  progress: "#1d56c9",
  interview: "#7436c9",
};
export type Colours = Readonly<Record<keyof typeof LIGHT, string>>;

const DARK: Colours = {
  sunken: "#0c0c0c",
  raised: "#1b1b1b",
  ink: "#f4f4f5",
  inkMuted: "#a6a6ae",
  line: "#2a2a2c",
  lit: "#2b2b2b",
  lineStrong: "#7a7a84",
  link: "#6ea9ff",
  action: "#1d61e8",
  onAction: "#ffffff",
  stop: "#cd2644",
  attention: "#fbbf24",
  ready: "#4fd9d0",
  success: "#4ade80",
  danger: "#fb7f93",
  progress: "#7ab0ff",
  interview: "#c4a1ff",
};
export const COLOURS = { light: LIGHT, dark: DARK } as const;

/** The ground of an application's row under a finger. The words of a state stand out from it. */
export const ROW_PRESSED = "sunken" satisfies keyof Colours;

/** The ground under a company's letter and under an icon of Settings, the same in light and dark. */
export const TILE: Readonly<Record<CompanyColour, string>> = {
  blue: "#028bc8",
  teal: "#019293",
  green: "#4a9413",
  amber: "#ce6601",
  red: "#c71e4a",
  pink: "#b13da3",
  purple: "#6545ce",
};

/** The ground of a step that is done, under a white tick. In the dark it is a tile's green, as the
 * colour of a state is a loud one for a whole ground. */
export const STEP_DONE = { light: LIGHT.success, dark: TILE.green } as const;

/** What a question over a screen lays on the screen behind it, in either theme. */
export const SHADE = { light: "rgba(12, 12, 12, 0.5)", dark: "rgba(0, 0, 0, 0.7)" } as const;

/** Steps of the 4 px grid. */
export const SPACE = { xs: 4, s: 8, m: 12, l: 16, xl: 24, xxl: 32 } as const;
export const CORNER = { chip: 4, square: 8, tile: 12, control: 14, head: 16, card: 20 } as const;
/** The least a finger hits for certain, by Android's own rule, which is the larger one. */
export const TOUCH = 48;
/** The side of an icon beside text, of one that stands alone, and of a notice's. */
export const ICON = { text: 18, alone: 24, large: 32 } as const;
/** The side of the square an icon of Settings stands in, of the round + on a large title's line, of
 * a company's tile in a row and on its own page, of a step's circle, and of a notice's mark. */
export const SIDE = { step: 26, square: 30, add: 40, tile: 44, head: 60, notice: 64 } as const;
/** A switch, the room around its thumb, a choice's circle and the ring of a chosen one. */
export const SWITCH = { width: 52, edge: 3, circle: 20, ring: 6 } as const;
export const CAMERA_HEIGHT = 280;
/** Wide enough to read, on a tablet too. */
export const WIDEST = 560;
export const HAIRLINE = 1;
/** The edge of a chosen option, and the line between two steps. */
export const EDGE = 2;
/** How much is left of a part that takes no press now, as in T3 Code. */
export const OFF = 0.45;
/** A picture from before the connection was lost, which the person can still read. */
export const OLD = 0.65;
/** How much is left of a main button while a finger is on it. */
export const PRESSED = 0.8;

/** The seven sizes of the approved drawings. The smallest is for the names of the tabs alone. */
export const SIZE = {
  tab: 11,
  meta: 13,
  small: 15,
  body: 17,
  heading: 20,
  title: 24,
  large: 34,
} as const;
export type Size = keyof typeof SIZE;
/** How far a part grows with the phone's text size. A title is large already, and its words must
 * still fit on a line. An icon or an initial must not fill its row, nor a bar its screen. */
export const MOST = { title: 2.5, large: 1.8, bar: 2, mark: 1.6 } as const;
export const WEIGHT = { regular: "400", medium: "500", strong: "600", bold: "700" } as const;
export const LINE_HEIGHT = { en: 1.35, ar: 1.6 } as const;
/** The room under a line, in parts of the text size, that the marks and dots of Arabic letters need.
 * A phone cuts a text at the end of its last line. */
export const BELOW = { en: 0, ar: 0.3 } as const;
