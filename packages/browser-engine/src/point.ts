// Pointing at a field of a tab's page, as T3 Code's picker points at an element. The page hears
// none of it: the app takes the mouse before the page does (tab-keys.ts), each point is looked up
// through the reader's connection, and the outline is drawn over the page (outline.ts).
import type { WebContents } from "electron";
import { type Colour, type Outline, outlineOn } from "./outline.ts";
import { type HeldFields, holdFields } from "./point-fields.ts";
import type { Point } from "./point-page.ts";
import type { PointedField } from "./pointed.ts";
import { agentActing } from "./presses.ts";
import type { PageReader } from "./snapshot.ts";

export type { PointedField } from "./pointed.ts";
export type { Colour } from "./outline.ts";
export type { Point } from "./point-page.ts";

/** What the person hears as they point. */
export interface Pointing {
  readonly colour: Colour;
  /** The field pointed at changed, to none with nothing there. */
  readonly onOver: (field: PointedField | undefined) => void;
  readonly onPick: (field: PointedField) => void;
  /** The page could not be read, so the pointing is over. */
  readonly onUnread: () => void;
}

export interface FieldPointer {
  /** The pointer is over this point of the page's view. */
  readonly over: (at: Point) => void;
  /** The person pressed there, which picks the field it means. */
  readonly press: (at: Point) => void;
  /** Goes to the next field of the page, or the one before. */
  readonly step: (by: 1 | -1) => void;
  /** Picks the field pointed at. */
  readonly pick: () => void;
  readonly stop: () => void;
}

// How long a read's fields stand for the page: for a point that means a field, and for one that
// means none, where the page may show a field since.
const FIELDS_MS = 5000;
const NOTHING_MS = 1000;
// How often the outline follows a page that scrolls or moves its fields.
const FOLLOW_MS = 250;

interface Held {
  readonly fields: HeldFields;
  readonly scale: number;
  readonly since: number;
}

/** The fields of the page now, read again once they are older than asked or one has gone. */
function fieldsNow(
  page: WebContents,
  reader: Pick<PageReader, "aside">,
  { over, onUnread }: { readonly over: AbortSignal; readonly onUnread: () => void },
) {
  let held: Held | undefined;
  const letGo = async () => {
    const old = held;
    held = undefined;
    await old?.fields.letGo();
  };
  const read = async (): Promise<Held | undefined> => {
    await letGo();
    const found = await reader.aside(async (tab, shown, late) => {
      const fields = await holdFields(tab, shown, late);
      return { fields, dots: await fields.dots() };
    }, over);
    if (over.aborted) return undefined;
    if ("refused" in found) {
      onUnread();
      return undefined;
    }
    const { fields, dots } = found.value;
    // A page's zoom counts in its dots, and the display's own scale does not change with it.
    held = { fields, scale: dots / page.getZoomFactor(), since: Date.now() };
    return held;
  };
  const now = (most: number) =>
    held !== undefined && Date.now() - held.since <= most ? Promise.resolve(held) : read();
  return { now, read, letGo, current: () => held };
}

/**
 * Runs each job once the one before it ended. A page that moves on takes away what a job asks, so
 * the first job to fail reads the page anew at the next one, and the second one in a row rises.
 */
function inOrder(over: () => boolean, forget: () => Promise<void>) {
  let work: Promise<void> = Promise.resolve();
  let failed = false;
  const run = async (job: () => Promise<void>) => {
    if (over()) return;
    try {
      await job();
      failed = false;
    } catch (cause) {
      if (over()) return;
      if (failed || cause instanceof TypeError || cause instanceof RangeError) throw cause;
      failed = true;
      await forget();
    }
  };
  return (job: () => Promise<void>): Promise<void> => {
    const next = work.then(() => run(job));
    work = next.catch(() => undefined);
    return next;
  };
}

/** The pointing under way on a page: what it works with, and where it is. */
interface Under extends Pick<Pointing, "onOver"> {
  readonly page: WebContents;
  readonly outline: Outline;
  readonly fields: ReturnType<typeof fieldsNow>;
  over: boolean;
  /** The place of the field pointed at. */
  current: number | undefined;
  told: string | undefined;
  /** Where the pointer is, while the mouse and not the keys chose the field. */
  mouse: Point | undefined;
}

async function draw({ page, outline, current }: Under, held: Held): Promise<void> {
  const box = current === undefined ? undefined : await held.fields.boxOf(current);
  const zoom = page.getZoomFactor();
  const inView = box && {
    x: box.x * zoom,
    y: box.y * zoom,
    width: box.width * zoom,
    height: box.height * zoom,
  };
  await outline.show(inView, held.scale);
}

async function pointTo(under: Under, held: Held, place: number | undefined): Promise<void> {
  under.current = place;
  const field = place === undefined ? undefined : held.fields.fields[place];
  const says = field === undefined ? undefined : JSON.stringify(field);
  await draw(under, held);
  if (under.over || says === under.told) return;
  under.told = says;
  under.onOver(field);
}

/** Points to what is at `at`. A pointer that rests there while the page moves reads nothing anew. */
async function look(under: Under, at: Point, moved: boolean): Promise<void> {
  const { page, fields } = under;
  let held = await fields.now(moved ? FIELDS_MS : Infinity);
  const zoom = page.getZoomFactor();
  const inPage = { x: at.x / zoom, y: at.y / zoom };
  let place = await held?.fields.at(inPage);
  const old = moved && held !== undefined && Date.now() - held.since > NOTHING_MS;
  if (place === "gone" || (place === undefined && old)) {
    held = await fields.read();
    place = await held?.fields.at(inPage);
  }
  if (held !== undefined) await pointTo(under, held, place === "gone" ? undefined : place);
}

async function stepBy(under: Under, by: 1 | -1): Promise<void> {
  under.mouse = undefined;
  const held = await under.fields.now(FIELDS_MS);
  const { fields, stops } = held?.fields ?? { fields: [], stops: [] };
  if (held === undefined || stops.length === 0) return;
  // By its words, as the page may have been read anew, and the mouse may be at one answer of a
  // question, whose first one the keys stop at.
  const from = stops.findIndex((place) => JSON.stringify(fields[place]) === under.told);
  const before = from === -1 && by === -1 ? 0 : from;
  const next = stops[(before + by + stops.length) % stops.length];
  if (next === undefined) return;
  // A page that scrolls under an act of the agent's would spoil it.
  if (!agentActing(under.page)) await held.fields.reveal(next);
  await pointTo(under, held, next);
}

/**
 * Keeps the field the keys chose while the page still has it, also under a new element as a page
 * draws its form again. Once it went, nothing is pointed at, so a pick adds nothing.
 */
async function stays(under: Under): Promise<void> {
  const { fields, current, told } = under;
  if (current === undefined || (await fields.current()?.fields.has(current)) === true) return;
  const held = await fields.read();
  const place = held?.fields.fields.findIndex((field) => JSON.stringify(field) === told);
  if (held !== undefined) await pointTo(under, held, place === -1 ? undefined : place);
}

/** The jobs of a pointing, each once the one before it ended. A failed one ends it with `end`. */
function jobsOf(under: Under, end: () => void) {
  const { page, fields } = under;
  const inTurn = inOrder(() => under.over || page.isDestroyed(), fields.letGo);
  const queue = (job: () => Promise<void>) => void inTurn(job).catch(end);
  // One look at a time waits, at where the pointer then is.
  let coming = false;
  const lookSoon = (moved: boolean) => {
    if (coming) return;
    coming = true;
    queue(async () => {
      coming = false;
      if (under.mouse !== undefined) return look(under, under.mouse, moved);
      await stays(under);
      const held = fields.current();
      if (held !== undefined) await draw(under, held);
    });
  };
  return { queue, lookSoon };
}

/** Points at the fields of `page`, which `reader` reads, until `stop`. */
export function pointAt(
  page: WebContents,
  reader: Pick<PageReader, "aside">,
  { colour, onOver, onPick, onUnread }: Pointing,
): FieldPointer {
  const ending = new AbortController();
  const end = () => {
    if (!under.over) onUnread();
  };
  const under: Under = {
    page,
    onOver,
    outline: outlineOn(page, colour),
    fields: fieldsNow(page, reader, { over: ending.signal, onUnread: end }),
    over: false,
    current: undefined,
    told: undefined,
    mouse: undefined,
  };
  const { fields, outline } = under;
  const { queue, lookSoon } = jobsOf(under, end);
  const follow = setInterval(() => lookSoon(false), FOLLOW_MS);
  const pick = () => {
    const field = fields.current()?.fields.fields[under.current ?? -1];
    if (field !== undefined && !under.over) onPick(field);
  };
  return {
    over: (at) => {
      under.mouse = at;
      lookSoon(true);
    },
    press: (at) => {
      under.mouse = at;
      queue(async () => {
        await look(under, at, true);
        pick();
      });
    },
    step: (by) => queue(() => stepBy(under, by)),
    pick: () =>
      queue(async () => {
        await stays(under);
        pick();
      }),
    stop: () => {
      if (under.over) return;
      under.over = true;
      clearInterval(follow);
      ending.abort();
      void outline.stop();
      void fields.letGo();
    },
  };
}
