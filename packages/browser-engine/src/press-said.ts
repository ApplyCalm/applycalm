// What the page a press landed in showed then, before the page heard the press. The app hears a
// press first, but a busy page answers what the app asks of it only after the press ran, when its
// form may be gone. So a reader in each frame (press-reader.ts) tells it as the press lands there.
import { Schema } from "effect";
import type { WebContents } from "electron";
import type { PageSaid } from "./outcome.ts";

export { FORM_READ, PRESS_SAID } from "./said-page.ts";

/** What each frame shows, by the frame's id. */
export type Said = ReadonlyMap<number, PageSaid>;

const Shown = Schema.Struct({
  text: Schema.String,
  fields: Schema.Array(Schema.String),
  password: Schema.Boolean,
  file: Schema.Boolean,
  invalid: Schema.Boolean,
  buttons: Schema.Array(Schema.String),
  pressed: Schema.String,
});

export const readSaid = Schema.decodeUnknownOption(Shown);

/** What a frame tells of a press: what it showed then, and when the press came. */
export const ToldSchema = Schema.Struct({ at: Schema.Finite, said: Shown });

/** A frame that told of a press, as Electron names it. Nothing the frame says of itself counts. */
export interface Teller {
  readonly frame: number;
  readonly address: string;
}

/** What one frame told of one press. */
interface Told extends Teller {
  readonly at: number;
  readonly said: PageSaid;
}

/** Presses that may share what was told of them: how many, how much, and whether all of it agrees. */
interface Group {
  readonly presses: number;
  readonly told: number;
  readonly same: boolean;
}

/** A press the app heard, and all that may have been told of it. */
export interface Press {
  readonly at: number;
  readonly told: Told[];
  group: Group;
}

// The app hears a press this long after it came at most. One it hears soon after is no other.
const HEARD_WITHIN_MS = 1000;
const HEARD_SOON_MS = 50;
// The clocks of the page and the app tell one moment this far apart at most.
const CLOCKS_MS = 20;
// The presses kept for a tab whose frames have yet to tell of them, and what is kept of each.
const MOST_KEPT = 5;

const agree = (one: Told, other: Told): boolean =>
  one.frame === other.frame && one.said.pressed === other.said.pressed;

/** The last presses in one tab, whichever of its frames each landed in. */
export function pressesIn() {
  let kept: readonly Press[] = [];
  return {
    /** A press the app heard at `at`. */
    lands(at: number): Press {
      const press: Press = { at, told: [], group: { presses: 1, told: 0, same: true } };
      kept = [...kept, press].slice(-MOST_KEPT);
      return press;
    },
    /** Gives what a frame told to the press it is of, or to each it may be of when more may be. */
    told(one: Told): void {
      const may = kept.filter(
        ({ at }) => at >= one.at - CLOCKS_MS && at <= one.at + HEARD_WITHIN_MS,
      );
      const [first] = may;
      const sure = first?.told.length === 0 && first.at <= one.at + HEARD_SOON_MS;
      const of = sure ? [first] : may;
      if (of.length === 0) return;
      // What may be of more than one press leaves none of them surer than all of them together.
      const groups = [...new Set(of.map(({ group }) => group))];
      const count = (what: "presses" | "told") =>
        groups.reduce((sum, group) => sum + group[what], 0);
      const same =
        groups.every((group) => group.same) &&
        of.every(({ told }) => told.every((other) => agree(one, other)));
      const group = { presses: count("presses"), told: count("told") + 1, same };
      for (const press of kept) if (groups.includes(press.group)) press.group = group;
      for (const press of of) press.told.splice(MOST_KEPT - 1, 1, one);
    },
    /** The page left for another document, which tells of no press in this one. */
    left(): void {
      kept = [];
    },
  };
}

export const hostOf = (address = ""): string => URL.parse(address)?.host ?? "";

/**
 * What the frame that `press` landed in showed then, "untold" when none told of it, or "doubt" when
 * what was told may be of another press that names another button. A frame that is on another site
 * than its address in `addresses`, taken as the app heard the press, is in doubt too.
 */
export function landedOn(
  { told, group }: Press,
  addresses: ReadonlyMap<number, string>,
): Told | "untold" | "doubt" {
  const last = told.at(-1);
  if (last === undefined) return "untold";
  const there = hostOf(addresses.get(last.frame)) === hostOf(last.address);
  // Each press is told of once at most, so with fewer told than presses, one of them told nothing.
  return group.same && there && group.told >= group.presses ? last : "doubt";
}

const heard = new WeakMap<WebContents, ReturnType<typeof pressesIn>>();

/** The frame `teller` of `page` told of a press, which counts only when the app heard it there. */
export const pressTold = (page: WebContents, teller: Teller, told: typeof ToldSchema.Type): void =>
  heard.get(page)?.told({ ...teller, ...told });

/** Keeps the presses in `page` from now on, until it leaves for another document. */
export function keepPresses(page: WebContents): void {
  const presses = pressesIn();
  heard.set(page, presses);
  page.on("did-navigate", () => presses.left());
}

/**
 * Notes a press the app heard in `page` just now, whoever made it, so what a frame tells of one is
 * never taken for another.
 */
export const pressLands = (page: WebContents): Press | undefined =>
  heard.get(page)?.lands(Date.now());
