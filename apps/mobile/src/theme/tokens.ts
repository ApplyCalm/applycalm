// The phone's design tokens: the desktop's colours in light and dark (packages/ui/src/styles.css),
// its corners and faces, and sizes for a screen held in the hand.

const LIGHT = {
  surface: "#fcfcfc",
  sunken: "#f5f5f6",
  raised: "#ffffff",
  ink: "#18181b",
  inkMuted: "#55555e",
  line: "#e4e4e7",
  lit: "#e8e8eb",
  lineStrong: "#80808a",
  accent: "#c84200",
  onAccent: "#ffffff",
  attention: "#9f6000",
  ready: "#0b6a70",
  success: "#0f6e3f",
  danger: "#be123c",
  progress: "#1d56c9",
  accountBlue: "#1f55c4",
  accountTeal: "#0b666b",
  accountGreen: "#256b1c",
  accountAmber: "#865000",
  accountRed: "#ab1f15",
  accountPink: "#a81a67",
  accountPurple: "#7034c4",
};
export type Colours = Readonly<Record<keyof typeof LIGHT, string>>;

const DARK: Colours = {
  surface: "#121212",
  sunken: "#0c0c0c",
  raised: "#1b1b1b",
  ink: "#f4f4f5",
  inkMuted: "#a6a6ae",
  line: "#2a2a2c",
  lit: "#2b2b2b",
  lineStrong: "#7a7a84",
  accent: "#f8b07a",
  onAccent: "#17100b",
  attention: "#fbbf24",
  ready: "#4fd9d0",
  success: "#4ade80",
  danger: "#fb7f93",
  progress: "#7ab0ff",
  accountBlue: "#7ab0ff",
  accountTeal: "#4fd9d0",
  accountGreen: "#86d95e",
  accountAmber: "#f5bd4f",
  accountRed: "#ff9488",
  accountPink: "#ff8fc6",
  accountPurple: "#c4a1ff",
};
export const COLOURS = { light: LIGHT, dark: DARK } as const;

/** What a question over a screen lays on the screen behind it, in either theme. */
export const SHADE = { light: "rgba(12, 12, 12, 0.5)", dark: "rgba(0, 0, 0, 0.7)" } as const;
/** A tenth of a colour, for the ground behind a company's initial. */
export const tint = (colour: string): string => `${colour}1a`;

/** Steps of the 4 px grid. */
export const SPACE = { xs: 4, s: 8, m: 12, l: 16, xl: 24, xxl: 32 } as const;
export const CORNER = { chip: 4, control: 6, card: 10, sheet: 14 } as const;
/** The least a finger hits for certain, by Android's own rule, which is the larger one. */
export const TOUCH = 48;
/** The side of an icon beside text, of one that stands alone, and of the camera's card. */
export const ICON = { text: 18, alone: 24, large: 32 } as const;
export const CAMERA_HEIGHT = 280;
/** Wide enough to read, on a tablet too. */
export const WIDEST = 560;
export const HAIRLINE = 1;
/** How much is left of a part that takes no press now, as in T3 Code. */
export const OFF = 0.45;

/** The desktop's five sizes, each one step larger, as the phone's own apps have them. */
export const SIZE = { meta: 13, small: 14, body: 16, heading: 17, title: 22, digits: 36 } as const;
export type Size = keyof typeof SIZE;
/** How far a part grows with the phone's text size. A title is large already, and its words must
 * still fit on a line. An icon or an initial must not fill its row, nor the bars of a live page its
 * screen. */
export const MOST = { title: 2.5, bar: 2, mark: 1.6 } as const;
export const WEIGHT = { regular: "400", medium: "500" } as const;
export const LINE_HEIGHT = { en: 1.5, ar: 1.6 } as const;
/** The room under a line, in parts of the text size, that the marks and dots of Arabic letters need.
 * A phone cuts a text at the end of its last line. */
export const BELOW = { en: 0, ar: 0.3 } as const;
export const FACE = { en: "IBM Plex Sans", ar: "IBM Plex Sans Arabic" } as const;
