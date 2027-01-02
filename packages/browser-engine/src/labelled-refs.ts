// The refs a read gives the controls their page hides, which Playwright gives none, and the
// controls they name (labelled.ts).
import type { ElementHandle, Frame, JSHandle, Page } from "playwright-core";
import type { Lookup } from "./links.ts";
import type { Pair } from "./labelled-page.ts";

/** What a read found of a control its page hides: how it shows, and what the page says of it. */
export interface Hidden {
  readonly role: string;
  readonly name: string;
  /** The words a person sees on each part the page draws for it. */
  readonly drawn: readonly string[];
  /** The words the page gave the control itself: its id, its name and its label for readers. */
  readonly words: string;
  /** The names of the groups the page has it in, the outermost first. */
  readonly groups: readonly string[];
  readonly type: string | null;
  readonly autocomplete: string | null;
  readonly placeholder: string | null;
  /** Whether an attribute of its own says that it is on or off, as a drawn control's does. */
  readonly saysState: boolean;
  /**
   * Which block of its frame holds it and the words a tick presses, as it has no label, or null for
   * one that takes the press itself. Those with the same number share one.
   */
  readonly block: number | null;
}

/** The hidden controls of one frame, as a read found them. */
export interface InFrame {
  readonly frame: Frame;
  readonly pairs: JSHandle<Pair[]>;
  readonly said: readonly Hidden[];
}

/** A control one ref names: its place among those of its frame, and what the read found of it. */
export interface Own {
  readonly frame: Frame;
  readonly pairs: JSHandle<Pair[]>;
  readonly at: number;
  readonly said: Hidden;
  /** Whether only the person fills it, once the guard was asked. */
  readonly theirs?: boolean | undefined;
}

const own = new WeakMap<Page, ReadonlyMap<string, Own>>();
// No ref is given twice, so an old one never names another control. Playwright's start with e or f.
let given = 0;
const OWN_REF = /^h\d+$/;

/** Whether `ref` names a control its page hides. */
export const isOwnRef = (ref: string): boolean => OWN_REF.test(ref);

/** The control `ref` names in the last read of `tab`. */
export const ownOf = (tab: Page, ref: string): Own | undefined => own.get(tab)?.get(ref);

/**
 * The place in `before` of the control at each place of `now`, or -1. One ticked by its words is
 * another once other elements show or hold them, as those may do or say something else, or once it
 * has a label.
 */
const placesIn = (now: Pair[], before: Pair[]): number[] =>
  now.map(({ input, by, block }) =>
    before.findIndex(
      (each) =>
        each.input === input &&
        each.block === block &&
        (block === undefined || each.by[0] === by[0]),
    ),
  );

/** Whether `found` still holds the control `own`, with the same role, name and drawn labels. */
export async function sameIn({ pairs, at, said }: Own, found: InFrame): Promise<boolean> {
  const places = await found.pairs.evaluate(placesIn, pairs);
  const now = found.said[places.indexOf(at)];
  const drawn = JSON.stringify(said.drawn);
  return now?.role === said.role && now.name === said.name && JSON.stringify(now.drawn) === drawn;
}

/** The refs the last read gave those of `found` that it showed too, each by its place. */
async function keptRefs(
  before: ReadonlyMap<string, Own>,
  { frame, pairs, said }: InFrame,
): Promise<(string | undefined)[]> {
  const known = [...before].filter(([, each]) => each.frame === frame);
  const first = known[0]?.[1];
  if (first === undefined) return [];
  // The frame may show another document since, whose controls are all new.
  const places = await pairs.evaluate(placesIn, first.pairs).catch(() => []);
  return places.map((place, at) => {
    const same = known.find(([, each]) => each.at === place);
    if (same === undefined) return undefined;
    const [ref, { said: old }] = same;
    return old.role === said[at]?.role && old.name === said[at]?.name ? ref : undefined;
  });
}

const wordsOf = ({ groups, words, type, autocomplete, placeholder }: Hidden): string =>
  JSON.stringify([groups, words, type, autocomplete, placeholder]);

/**
 * What the guard said of `before`, which `said` is now. One found the person's stays theirs, and
 * another is asked about again only once its page says something else of it, as a page may hide
 * hundreds. What the read shows of one that is on, and each act, ask the guard anew.
 */
const judgedOf = (before: Own | undefined, said: Hidden): boolean | undefined =>
  before?.theirs === true || (before !== undefined && wordsOf(before.said) === wordsOf(said))
    ? before.theirs
    : undefined;

/**
 * Gives each control of `found`, the hidden ones a read of `tab` found, its ref, by its frame's
 * place and its own. One the read before showed keeps its ref while its role and name stay.
 */
export async function giveRefs(tab: Page, found: readonly InFrame[]): Promise<string[][]> {
  const before = own.get(tab) ?? new Map<string, Own>();
  const kept = await Promise.all(found.map((each) => keptRefs(before, each)));
  const next = new Map<string, Own>();
  const refs = found.map(({ frame, pairs, said }, index) =>
    said.map((each, at) => {
      const ref = kept[index]?.[at] ?? `h${(given += 1)}`;
      const theirs = judgedOf(before.get(ref), each);
      next.set(ref, { frame, pairs, at, said: each, theirs });
      return ref;
    }),
  );
  own.set(tab, next);
  const old = new Set([...before.values()].map(({ pairs }) => pairs));
  await Promise.all([...old].map((pairs) => pairs.dispose()));
  return refs;
}

/** Notes what the guard said of controls the last read of `tab` found, each by its ref. */
export function keepJudged(tab: Page, judged: ReadonlyMap<string, boolean>): void {
  const now = [...(own.get(tab) ?? [])];
  own.set(
    tab,
    new Map(now.map(([ref, each]) => [ref, { ...each, theirs: judged.get(ref) ?? each.theirs }])),
  );
}

/** The control, the words a tick of it presses, or what holds both. */
type Part = "input" | "words" | "block";

/** An element of a control: its `part`, or what stands `up` steps around that in its block. */
interface Which {
  readonly part: Part;
  readonly up: number;
}

/**
 * The element `which` names of the control at `at`, while the page still holds it. Around the part
 * there is none once the block comes, which is a part of its own, nor where the block holds it no
 * more.
 */
function partAt(pairs: Pair[], { at, part: which, up }: Which & { at: number }): unknown {
  const pair = pairs[at];
  const getters = [
    ["Node", "isConnected"],
    ["Node", "parentElement"],
    ["Node", "parentNode"],
    ["Element", "assignedSlot"],
    ["Node", "nodeType"],
    ["ShadowRoot", "host"],
  ].map(([kind = "", name = ""]) => {
    const shape: unknown = Reflect.get(globalThis, kind);
    const node: unknown = typeof shape === "function" ? Reflect.get(shape, "prototype") : undefined;
    return typeof node === "object" && node !== null
      ? Reflect.getOwnPropertyDescriptor(node, name)?.get
      : undefined;
  });
  const [connected, parent, holder, slot, type, host] = getters.map(
    (getter) => (on: unknown) => (getter === undefined ? undefined : Reflect.apply(getter, on, [])),
  );
  const part: unknown = which === "words" ? pair?.by[0] : pair?.[which];
  const there = (element: unknown) =>
    element !== undefined && connected?.(element) === true ? element : null;
  if (up === 0) return there(part);
  const around: unknown[] = [part];
  // A click goes up through a slot and out of a shadow root too, which is a fragment with a host.
  while (around.at(-1) !== pair?.block) {
    const last = around.at(-1);
    const root = holder?.(last) ?? null;
    const out = root !== null && type?.(root) === 11 ? host?.(root) : null;
    const next = slot?.(last) ?? parent?.(last) ?? out ?? null;
    if (next === null) return null;
    around.push(next);
  }
  return there(around.slice(0, -1)[up]);
}

type Use<A> = (element: ElementHandle) => Promise<A>;

async function withPart<A>({ pairs, at }: Own, which: Which, use: Use<A>): Promise<Lookup<A>> {
  // A frame that moved on took its controls with it.
  const handle = await pairs.evaluateHandle(partAt, { at, ...which }).catch(() => undefined);
  if (handle === undefined) return { gone: true };
  try {
    const element = handle.asElement();
    return element === null ? { gone: true } : { gone: false, value: await use(element) };
  } finally {
    await handle.dispose();
  }
}

/** Uses the hidden control `ref` names, and lets it go after, as `withElement` does another. */
export async function withOwn<A>(tab: Page, ref: string, use: Use<A>): Promise<Lookup<A>> {
  const named = ownOf(tab, ref);
  return named === undefined ? { gone: true } : withPart(named, { part: "input", up: 0 }, use);
}

/**
 * Uses the words a tick of `ref` presses, what stands `up` steps around them in their block, which is
 * gone once the block comes, or the block that holds them and the control, or nothing for a control
 * that takes the press itself.
 */
export async function withWords<A>(
  tab: Page,
  {
    ref,
    part,
    up = 0,
  }: { readonly ref: string; readonly part: "words" | "block"; readonly up?: number },
  use: (words: ElementHandle | undefined) => Promise<A>,
): Promise<Lookup<A>> {
  const named = ownOf(tab, ref);
  if ((named?.said.block ?? null) === null || named === undefined)
    return { gone: false, value: await use(undefined) };
  return withPart(named, { part, up }, use);
}
