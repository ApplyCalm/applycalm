// What the live page shows of itself at one moment (live-page.ts).
import type { Picture } from "../../phone-link/live-tab.ts";
import type { CallName, FromComputer } from "../../phone-link/messages.ts";
import type { LiveTab, TabBar } from "./tabs.ts";

type Said<Type extends FromComputer["type"]> = Extract<FromComputer, { readonly type: Type }>;
/** A drop-down list the person opened, which no picture shows. */
export type List = NonNullable<Said<"choices">["list"]>;
/** The page's own message over it, which it waits on. */
export type Box = NonNullable<Said<"box">["box"]>;

/** What the person reads of what they did last. Without it, the picture alone shows it. */
export type Told =
  /** The first tap took the tab from the agent, and pressed nothing. */
  | "took"
  /** The page changed under the tap, so it did not go in. */
  | "missed"
  /** The form or its answer changed after the phone asked to give it back. */
  | "formChanged"
  | "unheard"
  | "takeFirst"
  /** Someone else holds the tab now. */
  | "taken"
  /** The computer did not do what the button asks. */
  | "refused"
  | "unsure"
  /** The connection ended before the last tap had an answer. */
  | "lost"
  /** The page may not have all the person typed. */
  | "cut"
  /** The page put them in a field they did not tap, which takes nothing from a phone. */
  | "tapFirst"
  /** The list closed in the page before the choice came. */
  | "listGone"
  /** The form the computer held went out on the person's Send it. */
  | "formSent"
  /** No answer came to that Send it, so nobody knows whether the form went out. */
  | "maybeSent";

/** A picture on the phone, by a number no other one has since the app started. */
export interface Frame {
  readonly key: number;
  /** Where the tab was as the picture came. */
  readonly address: string;
  readonly picture: Picture;
}

export type Asked = Extract<
  CallName,
  "takeControl" | "handBack" | "goBack" | "goForward" | "reload" | "sendHeldForm"
>;

export interface PageShown {
  /** Undefined until the computer named the tabs, on this connection or one before. */
  readonly tabs: readonly LiveTab[] | undefined;
  readonly tab: LiveTab | undefined;
  /** Whether the person had a page here, and none is left. A form that arrived ends it too. */
  readonly gone: boolean;
  /** Where the tab can go, while it is the one on show on the computer. */
  readonly bar: TabBar | undefined;
  /** The picture before the person, and the next one until the phone has drawn it. */
  readonly drawn: Frame | undefined;
  readonly coming: Frame | undefined;
  /** Whether the picture is from before the connection was lost, so it takes no tap. */
  readonly old: boolean;
  readonly yours: boolean;
  readonly locked: Said<"control">["locked"];
  readonly told: Told | undefined;
  /** The held form that went out last on the person's Send it here. */
  readonly sent: string | undefined;
  readonly asking: Asked | undefined;
  readonly question: string | undefined;
  /** What the phone's own field holds, or undefined while the keyboard is closed. */
  readonly typing: string | undefined;
  /** Whether that is a password, which no keyboard may learn. */
  readonly secret: boolean;
  readonly list: List | undefined;
  readonly box: Box | undefined;
  /** Whether the answer to `box` is on its way. */
  readonly answering: boolean;
}

export const NOTHING: PageShown = {
  tabs: undefined,
  tab: undefined,
  gone: false,
  bar: undefined,
  drawn: undefined,
  coming: undefined,
  old: false,
  yours: false,
  locked: null,
  told: undefined,
  sent: undefined,
  asking: undefined,
  question: undefined,
  typing: undefined,
  secret: false,
  list: undefined,
  box: undefined,
  answering: false,
};
/** What is known of one tab alone. */
const { drawn, coming, old, yours, locked, told, asking, typing, secret, list, box, answering } =
  NOTHING;
const done = { told, asking, question: undefined, typing, secret, list, box, answering };
export const NEW_TAB = { drawn, coming, old, yours, locked, ...done };
