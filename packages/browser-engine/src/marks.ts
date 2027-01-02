// A field found the person's stays theirs while its page lives, also once the page names it anew,
// draws it again or moves it to another frame (README; ARCHITECTURE §4.4). Playwright gives it
// another ref then, so each read looks for it by its element, and by its role and name. A change
// here is the owner's to read line by line (AGENTS.md, rule 28).
import { Schema } from "effect";
import type { ElementHandle, Page } from "playwright-core";
import type { Seen } from "./elements.ts";
import type { Element as Control } from "./guard/act.ts";
import { isPersonsField, type OddWords } from "./guard/odd.ts";
import { tells } from "./guard/meaning.ts";
import { allOf } from "./labelled-found.ts";
import { BATCH, withElement } from "./links.ts";
import { type Now, nowOn } from "./list-captions.ts";
import { listOnLabel } from "./lists-label.ts";
import { holdsIn, lookOn, mayBeBox, textsInBox } from "./text-box.ts";
import { keyOf } from "./values.ts";

/** A field found the person's. */
interface Mark {
  /** The refs its element had, each good while the tab's connection stays. */
  readonly refs: Set<string>;
  /** What the reads showed of it, one for each name it had. */
  readonly shown: Seen[];
  readonly element: ElementHandle;
  /**
   * Whether the page's own words told whose it was. They tell it again of a field drawn anew, so
   * its element alone is followed, and only while it holds a value or the text of a box the page
   * builds: one emptied and named anew, as a form that asks one thing at a time does, asks for
   * something else.
   */
  told: boolean;
  /**
   * The answers it showed, for a button that shows one, or nothing for a field. Its element alone is
   * followed, as another question may have the same answer, until the page asks something anew on the
   * button. One that shows no answer for a while, or that the page took away, keeps its mark.
   */
  readonly answers: Set<string> | undefined;
}

/** The fields found the person's in a document. */
export interface Marks {
  /** The connection the refs and the elements are of. */
  tab: Page | undefined;
  marks: Mark[];
  /** The refs whose elements were compared with those of the marks, as a ref names one for good. */
  readonly compared: Set<string>;
  /**
   * The most places to write in that a box the page builds itself had at a read, by its role and
   * name, as a new connection gives it another ref.
   */
  readonly open: Map<string, number>;
}

/** The refs found the person's in a document, each with its role and name. */
export interface Found {
  /** Every field found theirs, whose value each later read hides. */
  readonly theirs: Map<string, string>;
  /**
   * Those the guard found theirs by their own words, type or autocomplete, or by what the agent
   * said of them, which take nothing from the agent, rather than by a choice in them or a list
   * with no name.
   */
  readonly guarded: Map<string, string>;
  /** Those of them that are buttons showing an answer, which each later read hides too. */
  readonly captions: Map<string, string>;
  readonly marked: Marks;
}

export const noneFound = (): Found => ({
  theirs: new Map(),
  guarded: new Map(),
  captions: new Map(),
  marked: { tab: undefined, marks: [], compared: new Set(), open: new Map() },
});

/** Forgets what was found the person's, as a new document comes, which took its elements along. */
export function forgetFound({ theirs, guarded, captions, marked }: Found): void {
  for (const each of [theirs, guarded, captions, marked.compared, marked.open]) each.clear();
  marked.marks = [];
}

/** What the guard read of a field it found the person's. */
type Read = OddWords & {
  readonly type?: string | undefined;
  readonly autocomplete?: string | undefined;
};

/** Whether the words of `read` alone tell that it is the person's, without its type. */
function toldBy({ type: _type, autocomplete: _autocomplete, ...words }: Read): boolean {
  return isPersonsField(words);
}

/** Marks `element`, which the read showed as `seen` with `ref`, the person's in `found`. */
export async function mark(
  found: Found,
  { ref, seen, read }: { readonly ref: string; readonly seen: Seen; readonly read: Read },
  element: ElementHandle,
): Promise<void> {
  const told = toldBy(read);
  // A button showing an answer is followed in another way, so its mark stands for no field's.
  const has = (one: Mark) => one.answers === undefined && one.refs.has(ref) && (told || !one.told);
  if (found.marked.marks.some(has)) return;
  await add(found, [ref, seen], element, { told, answers: undefined });
}

/** Marks the button `element`, which the read showed as `seen` with `ref` and `answers` of theirs. */
export async function markCaption(
  found: Found,
  { ref, seen, answers }: Pick<Mark, "answers"> & { readonly ref: string; readonly seen: Seen },
  element: ElementHandle,
): Promise<void> {
  const known = found.marked.marks.find((one) => one.answers !== undefined && one.refs.has(ref));
  if (known === undefined) await add(found, [ref, seen], element, { told: false, answers });
  else for (const answer of answers ?? []) known.answers?.add(answer);
}

async function add(
  { marked }: Found,
  [ref, seen]: readonly [ref: string, seen: Seen],
  element: ElementHandle,
  how: Pick<Mark, "told" | "answers">,
): Promise<void> {
  const kept = (await element.evaluateHandle((node) => node)).asElement();
  if (kept !== null)
    marked.marks.push({ refs: new Set([ref]), shown: [seen], element: kept, ...how });
}

// What a page adds to a name as it changes how the field stands: "(confirmed)", "*" or ":".
const IN_BRACKETS = /\([^()]*\)|\[[^[\]]*\]/g;
const BETWEEN = /[^\p{L}\p{M}\p{N}]+/gu;
const plain = (name: string): string =>
  name.normalize("NFKC").toLowerCase().replaceAll(IN_BRACKETS, " ").replaceAll(BETWEEN, " ").trim();
const around = ({ groups = [], beside = "" }: Seen): string => JSON.stringify([groups, beside]);
// The roles of an answer, whose name another question may have too.
const ANSWERS = new Set(["checkbox", "option", "radio", "switch"]);

/**
 * Whether `now`, in a read that no longer shows the field `before`, is that field drawn again: one
 * of the same role and name, and with the same words around it when its name tells nothing of what
 * it asks, as "Number" or "Yes" does.
 */
export function isDrawnAgain(before: Seen, now: Seen): boolean {
  if (before.role !== now.role || plain(before.name) !== plain(now.name)) return false;
  const tellsAll = !ANSWERS.has(now.role) && tells(now.name);
  return tellsAll || around(before) === around(now);
}

/** What a frame shows of an element that may hold a value. */
interface ValueNode {
  readonly nodeName: unknown;
  readonly type?: unknown;
  readonly value?: unknown;
}

const readSame = Schema.decodeUnknownSync(
  Schema.Struct({ same: Schema.Boolean, holds: Schema.Boolean }),
);

const readStands = Schema.decodeUnknownSync(Schema.Boolean);

/** Notes that a read shows a box the page builds itself as `seen`, with `parts` to write in. */
export function noteOpen({ marked }: Found, seen: Seen, parts: number): void {
  const key = keyOf(seen);
  marked.open.set(key, Math.max(parts, marked.open.get(key) ?? 0));
}

const mostOpen = ({ marked }: Found, shown: readonly Seen[]): number =>
  Math.max(0, ...shown.map((seen) => marked.open.get(keyOf(seen)) ?? 0));
/** The most places to write in that the box `ref` names had, shown as `seen` or as before. */
export const openBefore = (found: Found, ref: string, seen: Seen): number =>
  mostOpen(found, [
    seen,
    ...found.marked.marks.filter(({ refs }) => refs.has(ref)).flatMap(({ shown }) => shown),
  ]);

/** What is known of a box the page builds itself: its roles, and the places to write in it had. */
interface Before {
  readonly roles: readonly string[];
  readonly open: number;
}

/**
 * Whether `element` is the one `held` holds, and whether it holds a value, or the text of a box the
 * page builds itself, by what was known `before`. One whose page breaks what it is asked holds one.
 */
async function compare(held: ElementHandle, element: ElementHandle, before?: Before) {
  const answer = await held
    .evaluate((own: ValueNode, other: unknown) => {
      if (own !== other) return { same: false, holds: false };
      try {
        return { same: true, holds: typeof own.value === "string" && own.value.trim() !== "" };
      } catch {
        return { same: true, holds: true };
      }
    }, element)
    // An element of another document cannot be compared, so it is another one.
    .catch(() => ({ same: false, holds: false }));
  const { same, holds } = readSame(answer);
  if (!same || holds || before === undefined) return { same, holds };
  const has = (look: Awaited<ReturnType<typeof lookOn>>) =>
    holdsIn(look, before.roles, before.open);
  return { same, holds: await lookOn(element).then(has, () => true) };
}

/** Whether the native list that `element` is drawn over was found the person's (lists-label.ts). */
export async function overTheirs(
  { marked }: Found,
  element: ElementHandle,
  { over }: Pick<Control, "over">,
): Promise<boolean> {
  const list = over === undefined ? null : await listOnLabel(element);
  if (list === null) return false;
  try {
    const each = await Promise.all(marked.marks.map((one) => compare(one.element, list)));
    return each.some(({ same }) => same);
  } finally {
    await list.dispose();
  }
}

/** Whether `element`, which the read showed as `seen` with `ref`, or the list under it was found so. */
export async function foundTheirs(
  found: Found,
  [ref, seen]: readonly [ref: string, seen: Seen],
  element: ElementHandle,
  read: Pick<Control, "over">,
): Promise<boolean> {
  return found.guarded.get(ref) === keyOf(seen) || (await overTheirs(found, element, read));
}

/** Adds `ref`, which the read shows as `seen`, to `one`, and hides and guards it as `one` was. */
function follow(found: Found, one: Mark, [ref, seen]: readonly [string, Seen]): void {
  one.refs.add(ref);
  one.shown.push(seen);
  const captions = one.answers === undefined ? [] : [found.captions];
  for (const refs of [found.theirs, found.guarded, ...captions]) refs.set(ref, keyOf(seen));
}

/** Follows the marks of `gone` whose element `ref` names now. */
async function followElement(
  tab: Page,
  found: Found,
  gone: readonly Mark[],
  at: readonly [string, Seen],
): Promise<void> {
  const { marked } = found;
  const lookup = await withElement(tab, at[0], (element) =>
    Promise.all(
      gone.map(async (one): Promise<{ one: Mark; same: boolean; now: Now }> => {
        const roles = [at[1], ...one.shown].map(({ role }) => role);
        const before = { roles, open: mostOpen(found, one.shown) };
        const { same, holds } = await compare(one.element, element, before);
        if (one.answers === undefined || !same)
          return { one, same, now: one.told && !holds ? "asksAnew" : "answers" };
        const was = { names: one.shown.map(({ name }) => name), answers: [...one.answers] };
        return { one, same, now: await nowOn(element, at[1].name, was) };
      }),
    ),
  );
  if (lookup.gone) return;
  // One that pauses may show its answer again under this ref, so the next read compares it again.
  const pauses = lookup.value.some(({ same, now }) => same && now === "pauses");
  if (!pauses) marked.compared.add(at[0]);
  for (const { one, same, now } of lookup.value) {
    if (!same || now === "pauses") continue;
    if (now === "asksAnew") marked.marks = marked.marks.filter((each) => each !== one);
    else follow(found, one, at);
    // Its new name may tell nothing of whose it is.
    one.told = false;
  }
}

// How many buttons their page took away keep their mark, as a form in one page draws many.
const MOST_AWAY = 20;

/** Those of `marks` whose element their page shows still, whatever it is by now. */
async function standing(marks: readonly Mark[]): Promise<Mark[]> {
  const each = await Promise.all(
    marks.map(async (one) => {
      const stands = await one.element
        .evaluate((node: { readonly isConnected?: unknown }) => node.isConnected === true)
        // Its frame went with it.
        .catch(() => false);
      return readStands(stands) ? [one] : [];
    }),
  );
  return each.flat();
}

/**
 * Forgets the oldest buttons of `gone` their page took away, past the newest `MOST_AWAY`, which it
 * may put back.
 */
async function forgetOldest({ marked }: Found, gone: readonly Mark[]): Promise<void> {
  const stay = new Set(await standing(gone));
  const drops = new Set(gone.filter((one) => !stay.has(one)).slice(0, -MOST_AWAY));
  marked.marks = marked.marks.filter((one) => !drops.has(one));
  await Promise.all([...drops].map(({ element }) => element.dispose()));
}

// The roles a field may have, also one whose page gives it a button's or a group's.
const FIELDS = new Set(
  "button checkbox combobox group listbox option radio searchbox slider spinbutton switch textbox".split(
    " ",
  ),
);

/** Whether `mark` is of an element that may be a box the page builds itself, or was one. */
const isBox = ({ answers, shown }: Mark): boolean =>
  answers === undefined && shown.some(({ role }) => mayBeBox(role));

/** The refs that such boxes had, each found the person's, whatever role they have by now. */
export const boxRefs = ({ marked }: Found): ReadonlySet<string> =>
  new Set(marked.marks.filter(isBox).flatMap(({ refs }) => [...refs]));

/**
 * The texts on show in the boxes of `found` that no ref of `seen` names any more, as Playwright runs
 * the words of an element with no role together with those around it.
 */
export async function looseTexts(
  found: Found,
  seen: ReadonlyMap<string, Seen>,
): Promise<readonly string[]> {
  const boxes = found.marked.marks.filter(
    (one) => isBox(one) && ![...one.refs].some((ref) => seen.has(ref)),
  );
  const texts = await Promise.all(
    (await standing(boxes)).map(async (one) =>
      (await one.element.isVisible())
        ? textsInBox(await lookOn(one.element), ["textbox"], mostOpen(found, one.shown))
        : [],
    ),
  );
  return texts.flat();
}

/** Finds in `seen`, what a read of `tab` shows, each field of `found` the page changed since. */
export async function followMarks(
  tab: Page,
  seen: ReadonlyMap<string, Seen>,
  found: Found,
): Promise<void> {
  const { marked } = found;
  if (marked.tab !== tab) {
    // A new connection counts its refs again, and holds no element of the one before.
    for (const refs of [found.theirs, found.guarded, found.captions, marked.compared]) refs.clear();
    for (const { refs } of marked.marks) refs.clear();
    marked.tab = tab;
  }
  const missing = () => marked.marks.filter(({ refs }) => ![...refs].some((ref) => seen.has(ref)));
  const fields = [...seen].filter(([, { role }]) => FIELDS.has(role));
  const others = () => fields.filter(([ref]) => !marked.marks.some(({ refs }) => refs.has(ref)));
  if (missing().length === 0) return;
  const had = marked.marks;
  const lookFor = async (
    all: readonly (readonly [string, Seen])[],
    gone: () => readonly Mark[],
  ) => {
    // A ref one mark has may name the element of another too, as of a button that pauses.
    const news = all.filter(([ref]) => !marked.compared.has(ref));
    for (let start = 0; start < news.length; start += BATCH) {
      const marks = gone();
      if (marks.length === 0) return;
      await allOf(
        news.slice(start, start + BATCH).map((at) => followElement(tab, found, marks, at)),
      );
    }
  };
  try {
    await lookFor(fields, missing);
    // Its page may have given one any other role, and what stands in it is the person's still.
    const stay = new Set(await standing(missing().filter(({ answers }) => answers === undefined)));
    const rest = [...seen].filter(([, { role }]) => !FIELDS.has(role));
    await lookFor(rest, () => missing().filter((one) => stay.has(one)));
  } finally {
    // Only now, as each element of a batch is compared with all the marks at once.
    const over = had.filter((one) => !marked.marks.includes(one));
    await Promise.all(over.map(({ element }) => element.dispose()));
  }
  const captions = missing().filter(({ answers }) => answers !== undefined);
  if (captions.length > MOST_AWAY) await forgetOldest(found, captions);
  for (const one of missing().filter(({ told, answers }) => !told && answers === undefined))
    for (const at of others())
      if (one.shown.some((before) => isDrawnAgain(before, at[1]))) follow(found, one, at);
}
