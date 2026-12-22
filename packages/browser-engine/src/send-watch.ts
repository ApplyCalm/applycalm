// Follows a form the person's own press sent, or their Send it, to what its site answered and what
// the page says after, so the application can move to Applied by itself on any site (PRD, Journey B
// step 9). It lets nothing go and holds nothing: the guard has decided before it is told.
import { Option, Schema } from "effect";
import type { WebContents, WebFrameMain } from "electron";
import { counts } from "./agent-press.ts";
import { framesOf } from "./frames.ts";
import { type Outcome, outcomeOf, type PageSaid, pressSends } from "./outcome.ts";
import { agentActing, carryPress } from "./presses.ts";
import { finderOnPage, type PressedBy, saidOnPage, SELECTORS } from "./said-page.ts";
import { kitOnPage } from "./written.ts";

/** How a form the person sent ended, as far as the page tells. */
export interface SendEnd {
  readonly outcome: Outcome;
  /** The host of the page that sent it. */
  readonly site: string;
  /** The addresses of the page and of its frame that sent it. */
  readonly from: readonly string[];
}

/** Who hears how a form the person sent ended. */
export interface SendWatch {
  /** Called as a form leaves tab `tabId`. Gives who to tell of its end, or nothing for no one. */
  readonly begins: (tabId: number) => ((end: SendEnd) => void) | undefined;
}

/** A request the guard let go, as far as the watch needs it. */
interface Left {
  readonly id: number;
  readonly url: string;
  readonly method: string;
  readonly frame?: WebFrameMain | null | undefined;
}

type Said = ReadonlyMap<number, PageSaid>;

/** The page as it was when the person pressed. */
interface Look {
  readonly page: WebContents;
  readonly main: number | undefined;
  readonly addresses: ReadonlyMap<number, string>;
  readonly said: Promise<Said>;
}

/** A form on its way, with every request the same press led to. */
interface Sending {
  readonly page: WebContents;
  readonly before: Look;
  readonly frame: number | undefined;
  /** Whether the form itself loads a page, as no script's request does. */
  loads: boolean;
  readonly tell: (end: SendEnd) => void;
  readonly waiting: Set<number>;
  /** Until when the page is read, once its site answered. */
  until: number | undefined;
  over: boolean;
}

// How long a page may take to say thanks once its site answered, and how often it is read.
const SAYS_WITHIN_MS = 10_000;
const LOOK_EVERY_MS = 250;
// A page that stands still, or one that goes, gives no answer.
const READ_LIMIT_MS = 2000;

const watches = new WeakMap<WebContents, SendWatch>();
const looks = new WeakMap<WebContents, Look>();
const sendings = new WeakMap<WebContents, Sending>();
const byRequest = new Map<number, Sending>();

const readSaid = Schema.decodeUnknownOption(
  Schema.Struct({
    text: Schema.String,
    fields: Schema.Array(Schema.String),
    password: Schema.Boolean,
    file: Schema.Boolean,
    invalid: Schema.Boolean,
    buttons: Schema.Array(Schema.String),
    pressed: Schema.String,
  }),
);

const wait = (ms: number) => new Promise<undefined>((done) => setTimeout(done, ms, undefined));

const nothing = () => undefined;

/** What `frame` shows, or nothing when it cannot be read, as one that is leaving. */
async function saidIn(frame: WebFrameMain, by: PressedBy): Promise<PageSaid | undefined> {
  const finder = `(${String(finderOnPage)})((${String(kitOnPage)})())`;
  const script = `(${String(saidOnPage)})(${finder}, "${by}", ${JSON.stringify(SELECTORS)})`;
  const read = frame.executeJavaScript(script).then((said: unknown) => said, nothing);
  return Option.getOrUndefined(readSaid(await Promise.race([read, wait(READ_LIMIT_MS)])));
}

/** What each frame of `page` shows, by the frame's id. */
async function saidBy(page: WebContents, by: PressedBy): Promise<Said> {
  const each = framesOf(page).map(async (frame) => {
    const id = frame.frameTreeNodeId;
    const said = await saidIn(frame, by);
    return said === undefined ? [] : [[id, said] as const];
  });
  return new Map((await Promise.all(each)).flat());
}

/** Notes what `page` shows now, as the person presses in it or the guard holds a form of it. */
export function lookBefore(page: WebContents, by: PressedBy): void {
  const frames = framesOf(page);
  looks.set(page, {
    page,
    main: frames[0]?.frameTreeNodeId,
    addresses: new Map(frames.map((frame) => [frame.frameTreeNodeId, frame.url])),
    said: saidBy(page, by),
  });
}

/** Tells `watch` how each form the person sends from `page` ended, from now on. */
export function watchSends(page: WebContents, watch: SendWatch): void {
  watches.set(page, watch);
  page.on("before-mouse-event", (_event, { type }) => {
    if (type === "mouseDown" && !agentActing()) lookBefore(page, "pointer");
  });
  page.on("before-input-event", (_event, { type, key }) => {
    if (type !== "keyDown" || agentActing()) return;
    if (key === "Enter" || key === " ") lookBefore(page, "key");
    // What a page saves while the person types is no form they sent.
    else looks.delete(page);
  });
}

/**
 * Gives `page`, which `opener` opened, the person's press there and what the opener showed, as its
 * form may leave from the new tab.
 */
export function carrySend(opener: WebContents, page: WebContents): void {
  carryPress(opener, page);
  const look = looks.get(opener);
  if (look !== undefined) looks.set(page, look);
}

/** The frames of `look` whose words count: the page, and the one that sent, or all from another tab. */
function countsIn(look: Look, page: WebContents, frame: number | undefined): readonly number[] {
  const all = [...look.addresses.keys()];
  return look.page === page ? all.filter((id) => id === look.main || id === frame) : all;
}

/** What `ids` say, as one page, or nothing when none could be read. */
function together(said: Said, ids: readonly number[]): PageSaid | undefined {
  const each = ids.flatMap((id) => said.get(id) ?? []);
  if (each.length === 0) return undefined;
  return {
    text: each.map(({ text }) => text).join("\n"),
    fields: each.flatMap(({ fields }) => fields),
    password: each.some(({ password }) => password),
    file: each.some(({ file }) => file),
    invalid: each.some(({ invalid }) => invalid),
    buttons: each.flatMap(({ buttons }) => buttons),
    pressed: each.findLast(({ pressed = "" }) => pressed !== "")?.pressed ?? "",
  };
}

/** Ends `sending`, and tells of it unless it is only what a page saved after some other press. */
function end(sending: Sending, outcome: Outcome, before: PageSaid | undefined): void {
  if (sending.over) return;
  sending.over = true;
  for (const id of sending.waiting) byRequest.delete(id);
  if (sendings.get(sending.page) === sending) sendings.delete(sending.page);
  const sent = sending.loads || (before !== undefined && pressSends(before));
  if (outcome === "unclear" && !sent) return;
  const { addresses } = sending.before;
  const ids = countsIn(sending.before, sending.page, sending.frame);
  const from = ids.flatMap((id) => addresses.get(id) ?? []);
  const own = (sending.frame === undefined ? undefined : addresses.get(sending.frame)) ?? from[0];
  sending.tell({ outcome, from, site: URL.parse(own ?? "")?.host ?? "" });
}

/** Reads the page of `sending` until it says thanks, or its time is up. */
async function follow(sending: Sending): Promise<void> {
  const { page, frame, before: look } = sending;
  const before = together(await look.said, countsIn(look, page, frame));
  if (before === undefined) return end(sending, "unclear", before);
  while (!sending.over && Date.now() < (sending.until ?? 0) && !page.isDestroyed()) {
    const [main] = framesOf(page);
    const ids = [main?.frameTreeNodeId, frame].flatMap((id) => id ?? []);
    const after = together(await saidBy(page, "key"), [...new Set(ids)]);
    if (after !== undefined && outcomeOf(before, after) === "applied")
      return end(sending, "applied", before);
    await wait(LOOK_EVERY_MS);
  }
  end(sending, "unclear", before);
}

const READS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * The guard let the request `left` of `page` go on the person's press in `sender`, or on their
 * Send it. A request that asks only for a page, or tells a counter of the visit, sends no form.
 */
export function sendLeft(page: WebContents, left: Left, loads: boolean, sender = page): void {
  if (READS.has(left.method) || counts(left.url)) return;
  const before = looks.get(sender);
  if (before === undefined) return;
  const known = sendings.get(page);
  if (known !== undefined && known.before === before) {
    known.waiting.add(left.id);
    known.loads ||= loads;
    byRequest.set(left.id, known);
    return;
  }
  const tell = watches.get(page)?.begins(page.id);
  if (tell === undefined) return;
  // A newer press tells more than the one before it.
  if (known !== undefined) known.over = true;
  const frame = left.frame?.frameTreeNodeId;
  const waiting = new Set([left.id]);
  const sending = { page, before, frame, loads, tell, waiting, until: undefined, over: false };
  sendings.set(page, sending);
  byRequest.set(left.id, sending);
}

/** The site of the request `id` answered with `status`, a redirect to another page among them. */
export function sendAnswered(id: number, status: number): void {
  const sending = byRequest.get(id);
  if (sending === undefined || status >= 400) return;
  const first = sending.until === undefined;
  sending.until = Date.now() + SAYS_WITHIN_MS;
  if (first) void follow(sending);
}

/** The request `id` is over, with or without an answer. */
export function sendOver(id: number): void {
  const sending = byRequest.get(id);
  byRequest.delete(id);
  sending?.waiting.delete(id);
  if (sending === undefined || sending.waiting.size > 0 || sending.until !== undefined) return;
  void sending.before.said.then((said) =>
    end(sending, "unclear", together(said, countsIn(sending.before, sending.page, sending.frame))),
  );
}
