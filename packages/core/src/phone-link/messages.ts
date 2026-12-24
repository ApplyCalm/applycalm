// What a phone and the computer say to each other once their connection is encrypted. Each side
// checks what it hears with these schemas, and both sides trust nothing that fails them.
import { Option, Schema } from "effect";
import type { Packed } from "./channel.ts";
import { join } from "./noise.ts";
import { PhoneName } from "./phone-name.ts";
import { LinkRefused } from "./refused.ts";

/** The version of these messages this app speaks, and the oldest it still understands. */
export const PROTOCOL = 1;
export const OLDEST_PROTOCOL = 1;

const Text = (max: number) => Schema.String.check(Schema.isMaxLength(max));
const Between = (minimum: number, maximum: number) =>
  Schema.Int.check(Schema.isBetween({ minimum, maximum }));
const Id = Between(1, 2 ** 31 - 1);

/** The first message of each side after the handshake. A later version may add to it. */
const Hello = Schema.Struct({
  type: Schema.Literal("hello"),
  protocol: Between(1, 1_000_000),
  oldest: Between(1, 1_000_000),
});
type Hello = typeof Hello.Type;

/** The code of one pairing, which prints as `<redacted>`. It is 16 random bytes in base64url. */
export const PairingCode = Schema.RedactedFromValue(
  Schema.String.check(Schema.isPattern(/^[\w-]{22}$/)),
);
export type PairingCode = typeof PairingCode.Type;

/** The most addresses a phone takes and keeps. */
export const MOST_HOSTS = 16;

/** Where a phone finds the computer: its private IP addresses and the one port it listens on. */
export const Place = Schema.Struct({
  hosts: Schema.Array(Schema.String.check(Schema.isPattern(/^[\d.:a-f]{2,45}$/i))).check(
    Schema.isBetweenLength(1, MOST_HOSTS),
  ),
  port: Between(1, 65_535),
});
export type Place = typeof Place.Type;

const PairAsk = Schema.Struct({
  type: Schema.Literal("pair"),
  code: PairingCode,
  name: PhoneName,
});
export type PairAsk = typeof PairAsk.Type;

const pair = { type: Schema.Literal("pair") };
/** The person has to press Allow, and can compare these digits with the computer's. */
const Waiting = Schema.Struct({
  ...pair,
  state: Schema.Literal("waiting"),
  digits: Schema.String.check(Schema.isPattern(/^\d{6}$/)),
});
const Refused = Schema.Struct({ ...pair, state: Schema.Literal("refused") });
/** Sent on each connection of a phone the person allowed, so it learns a new address in time. */
const Allowed = Schema.Struct({
  ...pair,
  state: Schema.Literal("allowed"),
  ...Place.fields,
  /** What the computer calls itself. One from before this says only where it is. */
  name: Schema.optionalKey(PhoneName),
});
/** What a phone hears of the computer that allowed it. */
export type Computer = Omit<typeof Allowed.Type, "type" | "state">;
export type NotAllowed = typeof Waiting.Type | typeof Refused.Type;

/** An application, as the desktop's own calls name it (`ApplicationIdSchema`). */
const Application = Schema.String.check(Schema.isPattern(/^\d{1,9}$/));

/** What an application waits on the person for, as `AttentionKind` in attention.ts names it. */
export const NeedKind = Schema.Literals([
  "question",
  "approval",
  "site",
  "fit",
  "cvChanges",
  "helper",
  "form",
  "ready",
  "agent",
  "failed",
]);

/** Every application that waits on the person, sent whole each time it changes. */
const NeedsYou = Schema.Struct({
  type: Schema.Literal("needsYou"),
  waiting: Schema.Array(
    Schema.Struct({
      application: Application,
      /** Null until the agent reads the job. */
      company: Schema.NullOr(Schema.String),
      role: Schema.NullOr(Schema.String),
      kind: NeedKind,
      /** The same for as long as the same thing waits. */
      key: Schema.String,
      /** The person asked for its next turn, which waits in the line for the agent at work. */
      inLine: Schema.optionalKey(Schema.Literal(true)),
      /** No call of a phone answers it, so the person does that on the computer. */
      onComputer: Schema.optionalKey(Schema.Literal(true)),
      /** The site to confirm is a job board's or a frame's. A computer from before leaves it out. */
      otherSite: Schema.optionalKey(Schema.Literal(true)),
    }),
  ),
});
export type NeedsYou = typeof NeedsYou.Type;

/** The desktop's `job:changed`: something about this application is new, so ask for it again. */
const JobChanged = Schema.Struct({ type: Schema.Literal("jobChanged"), application: Application });

const Pixels = Between(0, 100_000);
const Size = Between(1, 100_000);

/** The desktop's `browser:state`, without the look of the tab, which only the desktop changes. */
const BrowserState = Schema.Struct({
  type: Schema.Literal("browserState"),
  address: Schema.String,
  title: Schema.String,
  canGoBack: Schema.Boolean,
  canGoForward: Schema.Boolean,
  loading: Schema.Boolean,
  failed: Schema.optionalKey(Schema.String),
  tabs: Schema.Array(Schema.Struct({ id: Id, title: Schema.String, address: Schema.String })),
  shown: Between(0, 99),
});

/**
 * What a phone may ask for, by the name the desktop's page uses. A name that is not here does not
 * exist for a phone. Which of them the desktop carries out is its own list (phone-calls.ts), and
 * the rest wait for the live tab.
 */
export const CallName = Schema.Literals([
  "getJob",
  "answerQuestion",
  "answerSite",
  "chooseCv",
  "skipJob",
  "keepCvSwitches",
  "cvPage",
  "approveCv",
  "askCvChanges",
  "savedCvPdf",
  "tryJobAgain",
  "stopJob",
  "takeControl",
  "handBack",
  "sendHeldForm",
  "goBack",
  "goForward",
  "reload",
  "showTab",
  "moveApplication",
]);
export type CallName = typeof CallName.Type;

const Call = Schema.Struct({
  type: Schema.Literal("call"),
  /** The phone's own number for the call, which the answer repeats. */
  id: Id,
  name: CallName,
  /** Checked again with the schema of the desktop's own call. */
  input: Schema.optionalKey(Schema.Json),
});
const Answer = Schema.Union([
  Schema.Struct({
    type: Schema.Literal("answer"),
    id: Id,
    done: Schema.Literal(true),
    value: Schema.optionalKey(Schema.Json),
  }),
  Schema.Struct({ type: Schema.Literal("answer"), id: Id, done: Schema.Literal(false) }),
]);

/** A picture's number on this connection, from 1. It names the page the person was looking at. */
const PictureNumber = Between(1, 2 ** 32 - 1);
/** What the person did, on which tab, and the last picture they saw of it. */
const onPicture = { tab: Id, picture: PictureNumber };
/** A place on that picture, in the page's own pixels. */
const place = { x: Pixels, y: Pixels };

/** Send pictures of this tab, for a screen of this size in the page's own pixels. */
const Watch = Schema.Struct({
  type: Schema.Literal("watch"),
  tab: Id,
  width: Size,
  height: Size,
});
const Unwatch = Schema.Struct({ type: Schema.Literal("unwatch") });
/** The picture arrived, so the next one may leave. */
const Seen = Schema.Struct({ type: Schema.Literal("seen"), picture: PictureNumber });
const Tap = Schema.Struct({ type: Schema.Literal("tap"), ...onPicture, ...place });
const Distance = Between(-100_000, 100_000);
const Scroll = Schema.Struct({
  type: Schema.Literal("scroll"),
  ...onPicture,
  ...place,
  byX: Distance,
  byY: Distance,
});
const Key = Schema.Struct({
  type: Schema.Literal("key"),
  ...onPicture,
  key: Schema.Literals([
    "Enter",
    "Tab",
    "Backspace",
    "ArrowUp",
    "ArrowDown",
    "ArrowLeft",
    "ArrowRight",
  ]),
});
const Typed = Schema.Struct({
  type: Schema.Literal("text"),
  ...onPicture,
  text: Text(4000).check(Schema.isMinLength(1)),
});

/** Whether the place last tapped takes text, so the phone's keyboard opens or closes. */
const Field = Schema.Struct({
  type: Schema.Literal("field"),
  tab: Id,
  takesText: Schema.Boolean,
});

/** The drop-down list the page opened, which no picture shows, or null once it is closed. */
const Choices = Schema.Struct({
  type: Schema.Literal("choices"),
  tab: Id,
  list: Schema.NullOr(
    Schema.Struct({
      id: Id,
      options: Schema.Array(Schema.Struct({ label: Schema.String, disabled: Schema.Boolean })),
      /** The option chosen now, by its place in `options`. */
      chosen: Schema.NullOr(Between(0, 100_000)),
    }),
  ),
});
const Choose = Schema.Struct({
  type: Schema.Literal("choose"),
  tab: Id,
  list: Id,
  option: Between(0, 100_000),
});

/** The page's own message over it, or null once it is answered. An alert has no Cancel. */
const Box = Schema.Struct({
  type: Schema.Literal("box"),
  tab: Id,
  box: Schema.NullOr(
    Schema.Struct({ id: Id, kind: Schema.Literals(["alert", "confirm"]), message: Schema.String }),
  ),
});
const AnswerBox = Schema.Struct({
  type: Schema.Literal("answerBox"),
  tab: Id,
  box: Id,
  ok: Schema.Boolean,
});

/** Take this phone off the computer's list, as its person pressed Cancel just after Allow. A computer
 * from before this message ends the connection, which the phone is about to do as well. */
const Unpair = Schema.Struct({ type: Schema.Literal("unpair") });

/** Everything a phone may say once the person allowed it. */
const FromPhone = Schema.Union([
  PairAsk,
  Watch,
  Unwatch,
  Seen,
  Tap,
  Scroll,
  Key,
  Typed,
  Choose,
  AnswerBox,
  Call,
  Unpair,
]);
export type FromPhone = typeof FromPhone.Type;

const Words = Schema.Union([
  Waiting,
  Refused,
  Allowed,
  NeedsYou,
  JobChanged,
  BrowserState,
  Field,
  Choices,
  Box,
  Answer,
]);

/** A JPEG of the tab the phone watches, and the size of what it shows in the page's own pixels. */
export interface Picture {
  readonly type: "picture";
  readonly number: number;
  readonly width: number;
  readonly height: number;
  readonly jpeg: Uint8Array;
}
export type FromComputer = typeof Words.Type | Picture;

const refused = () => new LinkRefused({ why: "notUnderstood" });
const miswritten = () => new Error("This app wrote a message that its own schema refuses.");

function textOf({ kind, bytes }: Packed): string {
  if (kind !== "json") throw refused();
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw refused();
  }
}

/**
 * Both ways between a message and its bytes. A failure says neither what the message held nor
 * where it was wrong, as the schema's own error would quote it.
 */
function asJson<A, I>(schema: Schema.Codec<A, I>) {
  const json = Schema.fromJsonString(schema);
  const decode = Schema.decodeUnknownOption(json);
  const encode = Schema.encodeUnknownOption(json);
  return {
    read: (packed: Packed): A => Option.getOrThrowWith(decode(textOf(packed)), refused),
    write: (message: A): Packed => {
      const text = Option.getOrThrowWith(encode(message), miswritten);
      return { kind: "json", bytes: new TextEncoder().encode(text) };
    },
  };
}

const hello = asJson(Hello);
const words = asJson(Words);
const { read: readFromPhone, write: writeFromPhone } = asJson(FromPhone);
const { read: readPairAsk } = asJson(PairAsk);
export { readFromPhone, readPairAsk, writeFromPhone };

export const OUR_HELLO = hello.write({
  type: "hello",
  protocol: PROTOCOL,
  oldest: OLDEST_PROTOCOL,
});

/**
 * Refuses the hello of an app that no longer understands this one, which then has to update. The
 * version that first raises OLDEST_PROTOCOL also has to name an app too old for it.
 */
export function checkHello(packed: Packed, from: "phone" | "computer"): void {
  const theirs = hello.read(packed);
  if (theirs.oldest > PROTOCOL)
    throw new LinkRefused({ why: from === "phone" ? "updateComputer" : "updatePhone" });
}

// A picture's number, width and height, each in 32 bits, and then the JPEG.
const PICTURE_HEAD = 12;
const PictureHead = Schema.Struct({ number: PictureNumber, width: Size, height: Size });
const isPictureHead = Schema.is(PictureHead);

export function readFromComputer(packed: Packed): FromComputer {
  if (packed.kind === "json") return words.read(packed);
  const { bytes } = packed;
  if (bytes.length <= PICTURE_HEAD) throw refused();
  const view = new DataView(bytes.buffer, bytes.byteOffset, PICTURE_HEAD);
  const head = { number: view.getUint32(0), width: view.getUint32(4), height: view.getUint32(8) };
  if (!isPictureHead(head)) throw refused();
  return { type: "picture", ...head, jpeg: bytes.subarray(PICTURE_HEAD) };
}

export function writeFromComputer(message: FromComputer): Packed {
  if (message.type !== "picture") return words.write(message);
  if (!isPictureHead(message) || message.jpeg.length === 0) throw miswritten();
  const head = new Uint8Array(PICTURE_HEAD);
  const view = new DataView(head.buffer);
  view.setUint32(0, message.number);
  view.setUint32(4, message.width);
  view.setUint32(8, message.height);
  return { kind: "picture", bytes: join(head, message.jpeg) };
}
