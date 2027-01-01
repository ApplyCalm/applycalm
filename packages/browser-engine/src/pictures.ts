// Pictures of a tab for a viewer that may be slow, as the person's phone is (ARCHITECTURE §8). A
// picture may show what the person typed: it goes to its viewers alone, never to a log or an agent,
// and nothing the harness can call reaches this file. Only the recording the person turned on puts
// one in a file (§6.1). Chromium tells of what a tab draws through its debugger, which look.ts
// shares out. Tested on real tabs in
// apps/desktop/tests/e2e/phone-stream.e2e.ts, phone-stream-ends.e2e.ts, phone-turns.e2e.ts and
// phone-zoom.e2e.ts.
import { Option, Schema } from "effect";
import type { WebContents } from "electron";
import { asksOf, DRAWN, drawsUnseen, framesDrew, untilHeld } from "./drawings.ts";
import { type Shared, shareDebugger } from "./look.ts";

export interface TabPicture<Mark> {
  /** Its place among the pictures of this viewer, from 1. */
  readonly number: number;
  readonly tab: number;
  /** What the tab showed, as the viewer's `mark` said just before the picture was made. */
  readonly mark: Mark;
  /** The size of what it shows, in the page's own pixels. The picture itself may be smaller. */
  readonly width: number;
  readonly height: number;
  readonly jpeg: Uint8Array;
}

/** Who watches a tab. */
export interface Watching<Mark> {
  /** Notes what the tab shows, so an input made on an old picture can be told, or nothing yet. */
  readonly mark: (page: WebContents) => Promise<Mark | undefined>;
  readonly picture: (picture: TabPicture<Mark>) => void;
  /** The tab closed, so no more pictures come. */
  readonly ended: () => void;
}

export interface Viewer {
  /** The picture of this number arrived, so the next may leave. */
  readonly seen: (number: number) => void;
  /** Asks for a new picture though the page draws nothing, as after an input of the viewer's. */
  readonly renew: () => void;
  readonly leave: () => void;
}

// T3 Code's quality. The size keeps the largest picture well under the 4 MB of one message.
const JPEG = { format: "jpeg", quality: 70, maxWidth: 1600, maxHeight: 1600 };
// How long to wait after a picture that did not come, as while the page moves on.
const AGAIN_MS = 100;
// How long after a picture to look once more, as Chromium may tell nothing of what came right after.
const SURE_MS = 250;
const FOCUS = "Emulation.setFocusEmulationEnabled";
// Whether the page was parsed, after which it hears of the focus safely.
const PARSED = 'document.readyState !== "loading"';
const FRAMES = {
  autoAttach: true,
  waitForDebuggerOnStart: false,
  flatten: true,
  filter: [{ type: "iframe" }],
};
const NO_FRAMES = { autoAttach: false, waitForDebuggerOnStart: false, flatten: true };

const decodeFrame = Schema.decodeUnknownOption(
  Schema.Struct({
    data: Schema.String,
    sessionId: Schema.Number,
    metadata: Schema.Struct({
      deviceWidth: Schema.Number,
      deviceHeight: Schema.Number,
      timestamp: Schema.Number,
    }),
  }),
);
type Frame = Option.Option.Value<ReturnType<typeof decodeFrame>>;
const readSession = Schema.decodeUnknownSync(Schema.Struct({ sessionId: Schema.String }));

/** Reads a picture the tab tells of. A failure names none of it, as an error may be logged. */
function readFrame(params: unknown): Frame {
  const frame = Option.getOrUndefined(decodeFrame(params));
  if (frame === undefined) throw new Error("Chromium gave a picture of another shape");
  return frame;
}

/** One viewer's place at the stream of a tab. */
interface Seat {
  /** Whether its last picture arrived. */
  ready: boolean;
  /** Whether the tab may show something its last picture does not. */
  stale: boolean;
  /** Its last picture, to tell a change from the same page drawn again. */
  saw: string | undefined;
  /** Whether it asked for a new picture that no capture has begun for. */
  asked: boolean;
  /** Marks what the tab shows, and gives what hands the viewer the picture made next. */
  readonly marks: () => Promise<((frame: Frame) => void) | undefined>;
  readonly ended: () => void;
}

/** A picture on its way: none made before `since` will do. */
interface Awaited {
  since: number;
  readonly takes: (frame: Frame | undefined) => void;
}

interface Stream {
  readonly page: WebContents;
  readonly seats: Set<Seat>;
  /** Whether the relay holds the tab's debugger, or nothing while nobody does. */
  relay: boolean | undefined;
  /** Whether the stream's own session told the page that it has the focus. */
  focused: boolean;
  awaited: Awaited | undefined;
  working: boolean;
  /** Whether the page was looked at once more since its last picture. */
  sure: boolean;
  again: ReturnType<typeof setTimeout> | undefined;
  readonly stops: (() => void)[];
}

const streams = new WeakMap<WebContents, Stream>();

/** Sends commands whose failure means that the page or its debugger is gone, and its rules with it. */
function tells(page: WebContents, method: string, params: object = {}, session?: string): void {
  void Promise.allSettled([page.debugger.sendCommand(method, params, session)]);
}

/** Ends once the page drew what it shows now, and says whether it could: not while it is parsed. */
async function drawn(stream: Stream): Promise<boolean> {
  const { page } = stream;
  const asksPage = await asksOf(page);
  // Playwright tells the page itself. One told of the focus just as it was parsed crashes when the
  // tab moves on in that moment, and one that answers first does not.
  if (stream.relay === false && !stream.focused) {
    if ((await asksPage(PARSED)) !== true) return false;
    // A tab out of sight draws nothing until it is told.
    tells(page, FOCUS, { enabled: true });
    stream.focused = true;
  }
  await Promise.all([asksPage(DRAWN), framesDrew(page)]);
  return true;
}

/**
 * Has Chromium give what the tab shows now. It gives two more as the page draws, unless they are
 * answered, and then rests until it is asked again.
 */
function asks(stream: Stream, awaited: Awaited): void {
  const { page } = stream;
  awaited.since = Date.now();
  tells(page, "Page.stopScreencast");
  page.debugger.sendCommand("Page.startScreencast", JPEG).then(undefined, () => {
    // The page or its debugger went first, and the picture is asked for again.
    if (stream.awaited === awaited) awaited.takes(undefined);
  });
}

/** What the tab shows now, or nothing when its page or its debugger goes first. */
const captures = (stream: Stream) =>
  new Promise<Frame | undefined>((done) => {
    const takes = (frame: Frame | undefined) => {
      stream.awaited = undefined;
      done(frame);
    };
    stream.awaited = { since: 0, takes };
    asks(stream, stream.awaited);
  });

/** Notes which viewers' last picture is not `frame`. */
function differs({ seats }: Stream, frame: Frame): void {
  for (const seat of seats) seat.stale ||= seat.saw !== frame.data;
}

/** Makes one picture for the seats `due`, and says whether each of them got it. */
async function makes(stream: Stream, due: readonly Seat[]): Promise<boolean> {
  for (const seat of due) Object.assign(seat, { stale: true, asked: false });
  // The mark comes first, so a page that moves on in between makes the picture an old one.
  const marked = await Promise.all(due.map((seat) => seat.marks()));
  const gives = marked.filter((give) => give !== undefined);
  if (gives.length === 0) return false;
  // A page that moves on, crashes or closes takes the answer with it, and is asked again.
  const [drew] = await Promise.allSettled([untilHeld(stream.page, drawn(stream))]);
  if (drew.status === "rejected" || !drew.value || stream.seats.size === 0) return false;
  const frame = await captures(stream);
  if (frame === undefined) return false;
  stream.sure = false;
  // A change may show in this picture alone, so the seats that do not get it hear of it.
  differs(stream, frame);
  for (const give of gives) give(frame);
  return gives.length === due.length;
}

const dueIn = ({ seats }: Stream) =>
  [...seats].filter(({ ready, stale, asked }) => ready && (stale || asked));

/** Makes pictures, one at a time, for as long as a viewer waits for one. */
async function works(stream: Stream): Promise<void> {
  if (stream.working || stream.relay === undefined) return;
  stream.working = true;
  let came = true;
  try {
    for (let due = dueIn(stream); came && due.length > 0; due = dueIn(stream))
      came = await makes(stream, due);
  } finally {
    stream.working = false;
  }
  clearTimeout(stream.again);
  if (stream.seats.size === 0) return;
  if (!came) stream.again = setTimeout(() => void works(stream), AGAIN_MS);
  else if (!stream.sure) stream.again = setTimeout(() => void looksAgain(stream), SURE_MS);
}

/** Looks once more at a page that came to rest, and goes on when a viewer's picture is an old one. */
async function looksAgain(stream: Stream): Promise<void> {
  if (stream.working) return;
  stream.working = true;
  stream.sure = true;
  const frame = await captures(stream);
  stream.working = false;
  if (frame !== undefined) differs(stream, frame);
  void works(stream);
}

/** The page or its debugger is another one, so what the tab shows may be no viewer's last picture. */
function renews(stream: Stream): void {
  stream.awaited?.takes(undefined);
  for (const seat of stream.seats) seat.stale = true;
  void works(stream);
}

/** The tab's debugger has a new holder, or a new session that knows nothing of the stream. */
function shares(stream: Stream, { relay, fresh }: Shared): void {
  const { page } = stream;
  const own = stream.relay === false;
  stream.relay = relay;
  if (fresh) stream.focused = false;
  if (!relay) {
    // Playwright follows the frames itself.
    tells(page, "Target.setAutoAttach", FRAMES);
  } else if (own && !fresh) {
    // Chromium tells of a frame once, so Playwright hears of those there only when they are let go.
    tells(page, "Target.setAutoAttach", NO_FRAMES);
  }
  if (fresh) renews(stream);
}

function hears(stream: Stream, method: string, params: unknown): void {
  if (method === "Target.attachedToTarget" && stream.relay === false)
    // A frame's own session tells of the frames in it.
    tells(stream.page, "Target.setAutoAttach", FRAMES, readSession(params).sessionId);
  if (method !== "Page.screencastFrame") return;
  const frame = readFrame(params);
  const { awaited } = stream;
  if (awaited === undefined) {
    differs(stream, frame);
    // The same page drawn again is answered, so the change that comes after it is told too.
    if ([...stream.seats].some(({ stale }) => !stale))
      tells(stream.page, "Page.screencastFrameAck", { sessionId: frame.sessionId });
    void works(stream);
  } else if (frame.metadata.timestamp * 1000 < awaited.since) asks(stream, awaited);
  else awaited.takes(frame);
}

function starts(page: WebContents): Stream {
  const stream: Stream = {
    page,
    seats: new Set(),
    relay: undefined,
    focused: false,
    awaited: undefined,
    working: false,
    sure: false,
    again: undefined,
    stops: [],
  };
  const { debugger: debuggee } = page;
  const heard = (_event: unknown, method: string, params: unknown) => hears(stream, method, params);
  const crashed = () => renews(stream);
  const closed = () => {
    const seats = [...stream.seats];
    stream.seats.clear();
    ends(stream);
    for (const seat of seats) seat.ended();
  };
  debuggee.on("message", heard);
  page.on("render-process-gone", crashed);
  page.once("destroyed", closed);
  stream.stops.push(
    () => debuggee.off("message", heard),
    () => page.off("render-process-gone", crashed),
    () => page.off("destroyed", closed),
  );
  streams.set(page, stream);
  drawsUnseen(page, true);
  stream.stops.push(shareDebugger(page, (shared) => shares(stream, shared)));
  return stream;
}

/** The last viewer left, or the tab closed. Nothing of the stream stays on the page. */
function ends(stream: Stream): void {
  const { page } = stream;
  streams.delete(page);
  clearTimeout(stream.again);
  stream.awaited?.takes(undefined);
  if (!page.isDestroyed()) drawsUnseen(page, false);
  if (!page.isDestroyed() && stream.relay !== undefined) {
    tells(page, "Page.stopScreencast");
    if (!stream.relay) {
      tells(page, "Target.setAutoAttach", NO_FRAMES);
      tells(page, FOCUS, { enabled: false });
    }
  }
  for (const stop of stream.stops) stop();
}

/**
 * Gives pictures of the tab of `page`, the first at once. The next comes once the last was seen and
 * the page drew something since, and shows the page as it is then, so a slow viewer misses pictures
 * and never falls behind. Nothing is captured once the last viewer left.
 */
export function watchTab<Mark>(page: WebContents, watching: Watching<Mark>): Viewer {
  const stream = streams.get(page) ?? starts(page);
  let number = 0;
  const gives = (mark: Mark) => (frame: Frame) => {
    if (!stream.seats.has(seat)) return;
    number += 1;
    Object.assign(seat, { ready: false, stale: false, saw: frame.data });
    const { deviceWidth, deviceHeight } = frame.metadata;
    // Chromium gives the size in the screen's units, and a page at a zoom has other pixels than those.
    const zoom = page.getZoomFactor();
    const size = {
      width: Math.round(deviceWidth / zoom),
      height: Math.round(deviceHeight / zoom),
    };
    const jpeg = Buffer.from(frame.data, "base64");
    watching.picture({ number, tab: page.id, mark, ...size, jpeg });
  };
  const seat: Seat = {
    ready: true,
    stale: true,
    saw: undefined,
    asked: false,
    marks: async () => {
      const mark = await watching.mark(page);
      return mark === undefined ? undefined : gives(mark);
    },
    ended: watching.ended,
  };
  stream.seats.add(seat);
  void works(stream);
  return {
    seen: (arrived) => {
      if (arrived !== number) return;
      seat.ready = true;
      void works(stream);
    },
    renew: () => {
      seat.asked = true;
      void works(stream);
    },
    leave: () => {
      if (stream.seats.delete(seat) && stream.seats.size === 0) ends(stream);
    },
  };
}
