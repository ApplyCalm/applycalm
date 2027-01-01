// What a phone's input needs to know of a tab's page (ARCHITECTURE §8): which frame is under a tap
// or has the keyboard, whether that frame drew, and whether it heard an input. The frames from other
// sites run in other processes and answer through sessions of the tab's debugger of their own, as
// T3 Code's GuestInput.ts has it. A change here is the owner's to read line by line (rule 28).
import { Schema } from "effect";
import type { WebContents } from "electron";
import { followSessions } from "./frame-sessions.ts";
import { turnsOf } from "./presses.ts";

/** What a page that cannot take an input now throws: one that is gone, moved on or does not answer. */
export class NotReady extends Error {
  constructor(what: string, cause?: unknown) {
    super(`The page is not ready: ${what}`, { cause });
  }
}

/**
 * Tells the page it has the focus and waits until it drew, as a page out of sight hears nothing
 * before, and Chromium finds a tap's frame by what the page drew last.
 */
export async function readies(page: WebContents): Promise<void> {
  const params = { enabled: true };
  await send(page, { method: "Emulation.setFocusEmulationEnabled", params });
  await drawn(page, await mainFrameOf(page));
}

/** What the engine follows of a tab's page from the tab's start. */
interface Followed {
  /** The debugger's session of each frame in a process of its own, by the frame's id. */
  readonly sessions: ReadonlyMap<string, string>;
  /** How many documents the page itself has had. */
  loads: number;
  /** How many times the page, or a frame in it, moved on, also within one document. */
  moves: number;
  /** The same, and how many inputs went to the page, whoever's, as each may change its look. */
  changes: number;
  /**
   * The document of a frame from another site that heard the phone's last tap, if one did, and how
   * often the tab had changed hands.
   */
  tapped: { readonly document: string; readonly turns: number } | undefined;
}

const followed = new WeakMap<WebContents, Followed>();

// The inputs that may change what a page shows, by the person at the window, the agent or the phone.
const CHANGES: ReadonlySet<string> = new Set(["mouseDown", "mouseUp", "mouseWheel", "keyDown"]);
// Chromium gives -3, ERR_ABORTED, to a load that something stopped, which leaves the page there.
const ABORTED = -3;

/** Follows `page` for the phone's input, from the tab's start on. */
export function followForPhone(page: WebContents): void {
  const seen: Followed = {
    sessions: followSessions(page),
    loads: 0,
    moves: 0,
    changes: 0,
    tapped: undefined,
  };
  const moves = (whole = false) => {
    seen.moves += 1;
    seen.changes += 1;
    if (whole) seen.loads += 1;
  };
  followed.set(page, seen);
  page.on(
    "did-frame-navigate",
    (...navigated: [unknown, string, number, string, boolean, number, number]) => {
      moves(navigated[4]);
    },
  );
  page.on("did-navigate-in-page", () => moves());
  page.on("render-process-gone", () => moves(true));
  // Chromium's own page for a failed load comes with no word of a navigation.
  page.on("did-fail-load", (...failed: [unknown, number, string, string, boolean]) => {
    if (failed[1] !== ABORTED) moves(failed[4]);
  });
  const input = (_event: unknown, { type }: { readonly type: string }) => {
    if (CHANGES.has(type)) seen.changes += 1;
  };
  page.on("before-mouse-event", input);
  page.on("before-input-event", input);
}

export function followedOf(page: WebContents): Followed {
  const seen = followed.get(page);
  if (seen === undefined) throw new Error("The page is no tab of the browser");
  return seen;
}

// A page that lives answers within this. One that closes, or shows a box, may never answer.
const ANSWER_MS = 1000;
/** How long a page may take to draw before an input is refused. */
const DRAW_MS = 2000;
/** How long an input may take to be heard before it counts for nothing. */
const HEAR_MS = 1000;

/** What `work` gives, or `NotReady` when it fails or takes longer than `limit` milliseconds. */
async function within<A>(what: string, limit: number, work: Promise<A>): Promise<A> {
  const late = Promise.withResolvers<never>();
  const timer = setTimeout(() => late.reject(new NotReady(`${what} took too long`)), limit);
  try {
    return await Promise.race([work, late.promise]);
  } catch (cause) {
    throw cause instanceof NotReady ? cause : new NotReady(what, cause);
  } finally {
    clearTimeout(timer);
  }
}

export interface Command {
  readonly method: string;
  readonly params?: object;
  /** The session of the frame it is for, or none for the page's own. */
  readonly session?: string | undefined;
  readonly limit?: number;
}

/** Sends `command` through the tab's debugger, whoever holds it, and waits however long it takes. */
export async function starts(page: WebContents, command: Omit<Command, "limit">) {
  const { method, params = {}, session } = command;
  if (page.isDestroyed() || !page.debugger.isAttached()) throw new NotReady("no debugger");
  const answer: unknown = await page.debugger.sendCommand(method, params, session);
  return answer;
}

/** Sends `command` as `starts` does, and waits no longer than its limit. */
export const send = (page: WebContents, command: Command): Promise<unknown> =>
  within(command.method, command.limit ?? ANSWER_MS, starts(page, command));

const readMetrics = Schema.decodeUnknownSync(
  Schema.Struct({
    cssLayoutViewport: Schema.Struct({
      pageX: Schema.Number,
      pageY: Schema.Number,
      clientWidth: Schema.Number,
      clientHeight: Schema.Number,
    }),
  }),
);

/** The size of the page, or of the frame of `session`, and how far it is scrolled, in CSS pixels. */
export async function viewOf(page: WebContents, session?: string) {
  const { cssLayoutViewport: view } = readMetrics(
    await send(page, { method: "Page.getLayoutMetrics", session }),
  );
  return { left: view.pageX, top: view.pageY, width: view.clientWidth, height: view.clientHeight };
}

/** A frame of the page: its id, and the session of the process it runs in when not the page's own. */
export interface Frame {
  readonly id: string;
  readonly session: string | undefined;
}

interface Tree {
  readonly frame: { readonly id: string; readonly loaderId: string };
  readonly childFrames?: readonly Tree[];
}
const Tree: Schema.Codec<Tree> = Schema.Struct({
  frame: Schema.Struct({ id: Schema.String, loaderId: Schema.String }),
  childFrames: Schema.optionalKey(Schema.Array(Schema.suspend(() => Tree))),
});
const readTree = Schema.decodeUnknownSync(Schema.Struct({ frameTree: Tree }));

/** The frames of the process of `session`, the outermost first, each with the document it shows. */
export async function framesOf(page: WebContents, session?: string) {
  const { frameTree } = readTree(await send(page, { method: "Page.getFrameTree", session }));
  const listed = ({ frame, childFrames = [] }: Tree): (Frame & { document: string })[] => [
    { id: frame.id, session, document: frame.loaderId },
    ...childFrames.flatMap(listed),
  ];
  return listed(frameTree);
}

export async function mainFrameOf(page: WebContents): Promise<Frame> {
  const [main] = await framesOf(page);
  if (main === undefined) throw new NotReady("it has no frame");
  return main;
}

const readWorld = Schema.decodeUnknownSync(Schema.Struct({ executionContextId: Schema.Number }));
const readResult = Schema.decodeUnknownSync(
  Schema.Struct({
    result: Schema.Struct({
      value: Schema.optionalKey(Schema.Unknown),
      objectId: Schema.optionalKey(Schema.String),
    }),
    exceptionDetails: Schema.optionalKey(Schema.Unknown),
  }),
);

/** Reads what a script of ours gave, which never throws in a page that lives. */
function resultOf(answer: unknown) {
  const { result, exceptionDetails } = readResult(answer);
  if (exceptionDetails !== undefined) throw new NotReady("a script failed", exceptionDetails);
  return result;
}

interface Call {
  readonly script: string;
  readonly args?: readonly unknown[];
  readonly gives: "value" | "handle";
  readonly limit?: number;
  /** Runs right before the script goes, with nothing between, and throws to keep it back. */
  readonly before?: () => void;
}

/** Calls `script` in `frame`, in a world of ApplyCalm's own that the page's scripts cannot reach. */
export async function inFrame(page: WebContents, { id, session }: Frame, call: Call) {
  const world = { frameId: id, worldName: "applycalm-phone" };
  const { executionContextId } = readWorld(
    await send(page, { method: "Page.createIsolatedWorld", params: world, session }),
  );
  const params = {
    functionDeclaration: call.script,
    executionContextId,
    arguments: (call.args ?? []).map((value) => ({ value })),
    returnByValue: call.gives === "value",
    awaitPromise: call.gives === "value",
  };
  const { limit = ANSWER_MS } = call;
  call.before?.();
  return resultOf(await send(page, { method: "Runtime.callFunctionOn", params, session, limit }));
}

/** Lets go of what a call gave to hold in `frame`. One that is gone has let go of it already. */
function letGo(page: WebContents, { session }: Frame, objectId: string): void {
  const command = { method: "Runtime.releaseObject", params: { objectId }, session };
  void Promise.allSettled([send(page, command)]);
}

const DRAWN =
  "() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(true))))";

const PIXEL = { x: 0, y: 0, width: 1, height: 1 };

/** Ends once `frame` has drawn what it shows now. */
export async function drawn(page: WebContents, frame: Frame): Promise<void> {
  const draws = inFrame(page, frame, { script: DRAWN, gives: "value", limit: DRAW_MS });
  // A tab that nothing shows stops drawing until something takes what it drew last. Only the
  // page's own word that it drew counts, so a picture that fails changes nothing.
  if (!page.isDestroyed()) void Promise.allSettled([page.capturePage(PIXEL, { stayHidden: true })]);
  await draws;
}

const HEARS = `(types, limit) => new Promise((done) => {
  const ends = (heard) => {
    for (const type of types) removeEventListener(type, hears, true);
    clearTimeout(timer);
    done(heard);
  };
  const hears = (event) => event.isTrusted && ends(true);
  const timer = setTimeout(ends, limit, false);
  for (const type of types) addEventListener(type, hears, true);
})`;

/**
 * Listens in `frame` for an input of one of `types` that no script made. What it gives ends once
 * the frame heard one, and says so, or says no after a second. A page that is gone heard none.
 */
export async function listens(page: WebContents, frame: Frame, types: readonly string[]) {
  const { session } = frame;
  const { objectId } = await inFrame(page, frame, {
    script: HEARS,
    args: [types, HEAR_MS],
    gives: "handle",
  });
  if (objectId === undefined) throw new NotReady("nothing listens");
  const params = { promiseObjectId: objectId, returnByValue: true };
  const command = { method: "Runtime.awaitPromise", params, session, limit: HEAR_MS };
  const heard = Promise.allSettled([send(page, command)]);
  void heard.then(() => letGo(page, frame, objectId));
  return async (): Promise<boolean> => {
    const [answer] = await heard;
    return answer.status === "fulfilled" && resultOf(answer.value).value === true;
  };
}

const readNode = Schema.decodeUnknownSync(
  Schema.Struct({
    node: Schema.Struct({
      frameId: Schema.optionalKey(Schema.String),
      contentDocument: Schema.optionalKey(Schema.Unknown),
    }),
  }),
);

/** The frame that the element `which` of `parent` holds, or none when it holds no other. */
async function heldBy(page: WebContents, parent: Frame, which: object) {
  const { session } = parent;
  const { node } = readNode(
    await send(page, { method: "DOM.describeNode", params: which, session }),
  );
  // A document's own root names the frame it is in.
  if (node.frameId === undefined || node.frameId === parent.id) return undefined;
  // The debugger describes only a document that runs in the process it asks.
  if (node.contentDocument !== undefined) return { id: node.frameId, session };
  const own = followedOf(page).sessions.get(node.frameId);
  if (own === undefined) throw new NotReady("a frame from another site has no session");
  return { id: node.frameId, session: own };
}

const Quad = Schema.Array(Schema.Number);
const readBox = Schema.decodeUnknownSync(
  Schema.Struct({
    model: Schema.Struct({
      content: Quad,
      border: Quad,
      width: Schema.Number,
      height: Schema.Number,
    }),
  }),
);
const readHit = Schema.decodeUnknownSync(
  Schema.Struct({ backendNodeId: Schema.Number, frameId: Schema.String }),
);

const apart = (one: number, other: number) => Math.abs(one - other) > 0.5;

/** The box of `quad`, whose corners go around from the top left. */
function bounds([
  left = 0,
  top = 0,
  right = 0,
  top2 = 0,
  right2 = 0,
  bottom = 0,
  left2 = 0,
  bottom2 = 0,
]: readonly number[]) {
  const [width, height] = [right2 - left, bottom - top];
  // Where a place is in a frame the page mirrored, turned or skewed, nobody works out here.
  const slants =
    apart(left, left2) || apart(right, right2) || apart(top, top2) || apart(bottom, bottom2);
  if (slants || width < 0 || height < 0) throw new NotReady("a frame is not upright");
  return { left, top, width, height };
}

export interface Point {
  readonly x: number;
  readonly y: number;
}

/** Where `at` is within the upright frame that `element` holds, or nothing on its border. */
async function insideOf(
  page: WebContents,
  element: object,
  session: string | undefined,
  at: Point,
) {
  const { model } = readBox(
    await send(page, { method: "DOM.getBoxModel", params: element, session }),
  );
  const [content, border] = [bounds(model.content), bounds(model.border)];
  const [x, y] = [at.x - content.left, at.y - content.top];
  if (x < 0 || y < 0 || x >= content.width || y >= content.height) return undefined;
  // The box is as the page's transforms draw it, and the model's size is as before them.
  return { x: (x * model.width) / border.width, y: (y * model.height) / border.height };
}

// Frames within frames beyond this many are no employer's form.
const DEEPEST = 8;

/** A frame a tap goes through, and where in it, which is known of the outermost of a process. */
export interface Pass {
  readonly frame: Frame;
  readonly place: Point | undefined;
}

/**
 * The frame under `at` of the page, where in the frame's own process that is, and the frames the
 * tap goes through.
 */
export async function frameAt(page: WebContents, at: Point) {
  const passes: Pass[] = [];
  let place = at;
  let root = await mainFrameOf(page);
  for (let depth = 0; depth < DEEPEST; depth += 1) {
    const { session } = root;
    const { left, top } = await viewOf(page, session);
    const [x, y] = [Math.round(place.x + left), Math.round(place.y + top)];
    const params = { x, y, includeUserAgentShadowDOM: true };
    const hit = readHit(await send(page, { method: "DOM.getNodeForLocation", params, session }));
    const frame = { id: hit.frameId, session };
    passes.push({ frame: root, place });
    if (frame.id !== root.id) passes.push({ frame, place: undefined });
    const element = { backendNodeId: hit.backendNodeId };
    const held = await heldBy(page, frame, element);
    if (held === undefined || held.session === session) return { frame, place, passes };
    const inside = await insideOf(page, element, session, place);
    if (inside === undefined) return { frame, place, passes };
    [root, place] = [held, inside];
  }
  throw new NotReady("too many frames");
}

const FOCUSED_FRAME = `() => {
  let one = document.activeElement;
  while (one?.shadowRoot?.activeElement) one = one.shadowRoot.activeElement;
  return /^(I?FRAME|OBJECT|EMBED|FENCEDFRAME)$/i.test(one?.tagName ?? "") ? one : null;
}`;

/** The frame that has the page's keyboard focus: the page's own, or one inside it. */
export async function focusedFrame(page: WebContents): Promise<Frame> {
  let frame = await mainFrameOf(page);
  for (let depth = 0; depth < DEEPEST; depth += 1) {
    const call: Call = { script: FOCUSED_FRAME, gives: "handle" };
    const { objectId } = await inFrame(page, frame, call);
    if (objectId === undefined) return frame;
    const looked = heldBy(page, frame, { objectId });
    const held = await looked.finally(() => letGo(page, frame, objectId));
    if (held === undefined) return frame;
    frame = held;
  }
  throw new NotReady("too many frames");
}

const FIELD = `() => {
  let one = document.activeElement;
  while (one?.shadowRoot?.activeElement) one = one.shadowRoot.activeElement;
  if (one?.tagName === "TEXTAREA" || one?.isContentEditable) return "lines";
  if (one?.tagName !== "INPUT") return "none";
  // One that shows its password for a while says so in what a browser may fill in there.
  if (one.type === "password" || /password/.test(one.autocomplete)) return "password";
  return /^(button|checkbox|color|file|image|radio|range|reset|submit)$/.test(one.type) ? "none" : "line";
}`;
const readField = Schema.decodeUnknownSync(Schema.Literals(["line", "lines", "password", "none"]));

/** Whether `frame`'s focus is in a field of one line, in one of many lines, in one for a password,
 * which has one line too, or in none it knows. */
export async function fieldIn(page: WebContents, frame: Frame) {
  return readField((await inFrame(page, frame, { script: FIELD, gives: "value" })).value);
}

/** The document `frame` shows now, by its frame, as a frame can go on to another site's page. */
export async function documentIn(page: WebContents, { id, session }: Frame): Promise<string> {
  const shown = (await framesOf(page, session)).find((frame) => frame.id === id);
  if (shown === undefined) throw new NotReady("a frame is gone");
  return JSON.stringify([id, shown.document]);
}

/** Whether the phone's last tap was in `frame`, as it is now, with the tab in the same hands since. */
export async function tappedIn(page: WebContents, frame: Frame): Promise<boolean> {
  const shown = await documentIn(page, frame);
  const { tapped } = followedOf(page);
  return tapped?.document === shown && tapped.turns === turnsOf(page);
}
