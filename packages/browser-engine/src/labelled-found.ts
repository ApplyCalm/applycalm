// Asks a frame for the radio buttons, boxes and file fields it hides and draws on a label, a button
// or a link (labelled.ts), by the functions of labelled-page.ts.
import { Schema } from "effect";
import type { Frame, JSHandle } from "playwright-core";
import { GROUP_ROLES } from "./read-roles.ts";
import { fitsField, takesFile } from "./guard/files.ts";
import {
  besideOnPage,
  itemsOnPage,
  othersOnPage,
  pursesOnPage,
  sharesOnPage,
  sortedOnPage,
} from "./labelled-beside.ts";
import { aimOnPage, linesOnPage } from "./labelled-aim.ts";
import { GROUP_TAGS, groupsOnPage } from "./labelled-groups.ts";
import {
  type Boxes,
  boxesOnPage,
  elementsOnPage,
  lookOnPage,
  wordsOnPage,
} from "./labelled-look.ts";
import {
  ASKED,
  candidatesOnPage,
  ownOnPage,
  type Pair,
  pairsOnPage,
  searchOnPage,
  shownOnPage,
  type Tools,
} from "./labelled-page.ts";
import type { InFrame } from "./labelled-refs.ts";
import { kitOnPage } from "./written.ts";

const Shows = Schema.Struct({
  role: Schema.Literals(["radio", "checkbox", "switch", "button"]),
  name: Schema.String,
  /** The words of each part the page draws for it, without the question before a file field's. */
  drawn: Schema.Array(Schema.String),
  marks: Schema.Array(Schema.Literals(["checked", "checked=mixed", "disabled", "required"])),
  /** Whether Playwright's tree holds the control itself, with no ref. */
  inTree: Schema.Boolean,
});
const Own = Schema.Struct({
  groups: Schema.Array(Schema.String),
  type: Schema.NullOr(Schema.String),
  autocomplete: Schema.NullOr(Schema.String),
  placeholder: Schema.NullOr(Schema.String),
  saysState: Schema.Boolean,
  /** The words a file field has of its own, and the types it takes. */
  words: Schema.String,
  accept: Schema.NullOr(Schema.String),
  /** Whether only where it stands joins it to what may open it. */
  guessed: Schema.Boolean,
  /** Which block holds it and its words, as it has no label. Those with the same number share one. */
  block: Schema.NullOr(Schema.Number),
});
const readShown = Schema.decodeUnknownSync(Schema.NullOr(Schema.Array(Shows)));
const readOwn = Schema.decodeUnknownSync(Schema.NullOr(Schema.Array(Own)));
const readSays = Schema.decodeUnknownSync(Schema.Array(Schema.String));

const GROUPS = [GROUP_TAGS, ...Array.from(GROUP_ROLES, (role) => `[role~="${role}" i]`)].join();

export type Held = { dispose(): Promise<void> };
type Handles = Omit<{ [Name in keyof Tools]: JSHandle<Tools[Name]> }, "asked">;

/** The hidden controls of a frame, with what the page is asked by where they stand. */
export interface Found extends InFrame {
  readonly said: readonly (typeof Shows.Type & typeof Own.Type)[];
  readonly tools: Handles & Pick<Tools, "asked">;
}

/** What each of `jobs` gives. It waits for all, so one that fails leaves none still at work. */
export async function allOf<A>(jobs: readonly Promise<A>[]): Promise<A[]> {
  await Promise.allSettled(jobs);
  return Promise.all(jobs);
}

/**
 * What `asked` gives of `frame`, or `failed` when the page there broke it, as a page may throw in
 * what it is asked by, or take that away. A frame that went took its controls with it, and the read
 * then starts again. Any other failure rises.
 */
export async function ofPage<A, B>(frame: Frame, asked: Promise<A>, failed: B): Promise<A | B> {
  try {
    return await asked;
  } catch (cause) {
    // Playwright gives what a page throws as a plain error, so one of these kinds is our own.
    if (cause instanceof TypeError || cause instanceof RangeError) throw cause;
    // One that still answers is there, and so is the browser, so its page is what failed.
    const there = frame.isDetached() || (await frame.evaluate(() => true).catch(() => false));
    if (!there) throw cause;
    return failed;
  }
}

/** What a frame says of a radio button, a box or a file field. */
interface InputNode {
  readonly checkVisibility: (asked: { visibilityProperty: boolean }) => boolean;
  readonly getBoundingClientRect: () => { readonly width: number; readonly height: number };
  readonly ownerDocument: {
    readonly defaultView: {
      getComputedStyle(of: unknown): { readonly pointerEvents: string };
    } | null;
  };
}

/** Whether one of `inputs` is one Playwright's read gives no ref (Playwright 1.66). */
const someHidden = (inputs: InputNode[]): boolean =>
  inputs.some((input) => {
    const { width, height } = input.getBoundingClientRect();
    const style = input.ownerDocument.defaultView?.getComputedStyle(input);
    const visible = input.checkVisibility({ visibilityProperty: true });
    return !visible || width === 0 || height === 0 || style?.pointerEvents === "none";
  });

const only = (pairs: Pair[], places: number[]): Pair[] =>
  pairs.filter((_pair, at) => places.includes(at));

type Keep = <A extends Held>(handle: A) => A;

/** The search of `frame` for what stands beside a choice with no label. `keep` takes each handle. */
async function besideIn(
  frame: Frame,
  { tools, boxes }: { tools: Found["tools"]; boxes: JSHandle<Boxes> },
  keep: Keep,
) {
  const others = keep(await frame.evaluateHandle(othersOnPage, tools));
  const itemsOf = keep(await frame.evaluateHandle(itemsOnPage, { tools, others }));
  const sort = keep(await frame.evaluateHandle(sortedOnPage));
  const purses = keep(await frame.evaluateHandle(pursesOnPage, tools));
  const purse = keep(await purses.evaluateHandle(({ shared }) => shared));
  const sharesOf = keep(await frame.evaluateHandle(sharesOnPage, { others, itemsOf, sort, purse }));
  const lines = keep(await frame.evaluateHandle(linesOnPage, { tools, boxes }));
  const aim = keep(await frame.evaluateHandle(aimOnPage, { tools, lines }));
  return keep(await frame.evaluateHandle(besideOnPage, { tools, others, sharesOf, purses, aim }));
}

async function searchIn(frame: Frame, held: Set<Held>): Promise<Found | undefined> {
  if (!(await frame.locator(ASKED.hidden).evaluateAll(someHidden))) return undefined;
  const keep: Keep = (handle) => {
    held.add(handle);
    return handle;
  };
  const kit = keep(await frame.evaluateHandle(kitOnPage));
  const elements = keep(await frame.evaluateHandle(elementsOnPage, kit));
  const boxes = keep(await frame.evaluateHandle(boxesOnPage, { kit, elements }));
  const look = keep(await frame.evaluateHandle(lookOnPage, { kit, boxes }));
  const words = keep(await frame.evaluateHandle(wordsOnPage, { kit, look }));
  const groupsOf = keep(
    await frame.evaluateHandle(groupsOnPage, { kit, elements, groups: GROUPS }),
  );
  const tools = { kit, look, words, groupsOf, asked: ASKED };
  const beside = await besideIn(frame, { tools, boxes }, keep);
  const found = keep(await frame.evaluateHandle(candidatesOnPage, { tools, beside }));
  const says = readSays(await found.evaluate((page) => page.says));
  const taking = says.flatMap((each, index) => (takesFile(each) ? [index] : []));
  const search = keep(await frame.evaluateHandle(searchOnPage, { tools, found, taking }));
  const asking = { tools, found, search };
  const paired = keep(await frame.evaluateHandle(pairsOnPage, asking));
  const shown = readShown(await paired.evaluate(shownOnPage, asking)) ?? [];
  const own = readOwn(await paired.evaluate(ownOnPage, tools)) ?? [];
  const both = shown.flatMap((each, at) => {
    const its = own[at];
    if (its === undefined) return [];
    const fits = !its.guessed || fitsField(each.name, { own: its.words, accept: its.accept });
    return fits ? [{ at, said: { ...each, ...its } }] : [];
  });
  if (both.length === 0) return undefined;
  const places = both.map(({ at }) => at);
  const pairs = keep(await paired.evaluateHandle(only, places));
  return { frame, pairs, said: both.map(({ said }) => said), tools };
}

/**
 * The controls `frame` hides and draws on something else, or nothing when it hides none so, keeps
 * back what tells or breaks the search. Each part of the page it holds goes into `held`, to be let go.
 */
export const foundIn = (frame: Frame, held: Set<Held>): Promise<Found | undefined> =>
  ofPage(frame, searchIn(frame, held), undefined);
