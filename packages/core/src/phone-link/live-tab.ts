// What a phone and the computer say of the one tab the phone watches (ARCHITECTURE §8). A phone names
// a picture by its number alone, and the computer looks up what it made that picture on.
import { Option, Schema } from "effect";
import { Application, Between, Id } from "./fields.ts";
import { join } from "./noise.ts";

const Pixels = Between(0, 100_000);
const Size = Between(1, 100_000);

/** A picture's number on this connection, from 1. It names the page the person was looking at. */
const PictureNumber = Between(1, 2 ** 32 - 1);
/** The phone's own number for what the person did, which the computer's answer repeats, and where. */
const input = { id: Id, tab: Id };
/** The last picture the person saw as they did it. */
const onPicture = { ...input, picture: PictureNumber };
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
  text: Schema.String.check(Schema.isBetweenLength(1, 4000)),
});
/** Chooses an option of the list the computer sent, by its place there. */
const Choose = Schema.Struct({
  type: Schema.Literal("choose"),
  ...input,
  list: Id,
  option: Between(0, 100_000),
});
const AnswerBox = Schema.Struct({
  type: Schema.Literal("answerBox"),
  ...input,
  box: Id,
  ok: Schema.Boolean,
});

export const FromWatcher = [
  Watch,
  Unwatch,
  Seen,
  Tap,
  Scroll,
  Key,
  Typed,
  Choose,
  AnswerBox,
] as const;
export type FromWatcher = (typeof FromWatcher)[number]["Type"];

/** The input of the calls `takeControl`, `goBack`, `goForward` and `reload`. */
export const OnTab = Schema.Struct({ tab: Id });
const Question = Schema.String.check(Schema.isBetweenLength(1, 80));
export const HandBackChoice = Schema.Struct({
  question: Question,
  answer: Schema.Literals(["fill", "applied", "cancel"]),
});
export type HandBackChoice = typeof HandBackChoice.Type;

/** An ordinary Hand back names the application alone. Only an answer names a question. */
export const HandBack = Schema.Union([
  Application,
  Schema.Struct({ application: Application, choice: HandBackChoice }),
]);
export type HandBack = typeof HandBack.Type;
export const HandBackResult = Schema.UndefinedOr(
  Schema.Union([Schema.Struct({ question: Question }), Schema.Literal("changed")]),
);
export type HandBackResult = typeof HandBackResult.Type;
export const parseHandBack = Schema.decodeUnknownSync(HandBackResult);

/** A phone also names the tab it holds. */
export const OnTabOfJob = Schema.Struct({
  tab: Id,
  application: Application,
  choice: Schema.optionalKey(HandBackChoice),
});

/** Why no phone may touch the tab now: the agent's own setup, or the person points at a field. */
const Locked = Schema.Literals(["ownSetup", "pointing"]);

/** Whether this phone holds control of the tab it watches. Sent as it watches and at each change. */
const Control = Schema.Struct({
  type: Schema.Literal("control"),
  tab: Id,
  yours: Schema.Boolean,
  locked: Schema.NullOr(Locked),
});

/** The tab closed, or is no application's any more, so no more pictures of it come. */
const Unwatched = Schema.Struct({ type: Schema.Literal("unwatched"), tab: Id });

/**
 * What became of an input. `sent` reached the page. `took` is the first tap on a tab the agent
 * fills: it gave the person control and touched nothing. With any other, nothing more goes in, but
 * the first letters of a text may be in the page by then. So a phone never sends a text again by
 * itself. It shows the new picture, on which the person sees what arrived.
 */
export const Became = Schema.Literals([
  "sent",
  "took",
  /** The phone does not watch that tab. */
  "otherTab",
  /** This phone does not hold control of it. */
  "noControl",
  /** The agent took the tab again. */
  "agentsTab",
  "ownSetup",
  "pointing",
  /** The page or the hands on it changed since that picture. */
  "oldPicture",
  /** The page is still coming, or its place moved. */
  "notReady",
  /** No field was tapped to type in. */
  "tapFirst",
  /** The page did not hear it. */
  "unheard",
  /** The list or the message is closed, or that option cannot be chosen. */
  "gone",
]);
export type Became = typeof Became.Type;
const InputAnswer = Schema.Struct({
  type: Schema.Literal("input"),
  id: Id,
  became: Became,
  /** The field did not take the text as it is, as one with a longest length can do. */
  kept: Schema.optionalKey(Schema.Literal(false)),
});

/** Whether the place last tapped takes text, so the phone's keyboard opens or closes. */
const Field = Schema.Struct({
  type: Schema.Literal("field"),
  tab: Id,
  takesText: Schema.Boolean,
  /** The text is a password, which no keyboard may learn. */
  password: Schema.optionalKey(Schema.Literal(true)),
});

/** The drop-down list the person opened, which no picture shows, or null once it is closed. */
const Choices = Schema.Struct({
  type: Schema.Literal("choices"),
  tab: Id,
  list: Schema.NullOr(
    Schema.Struct({
      id: Id,
      options: Schema.Array(
        Schema.Struct({
          label: Schema.String,
          disabled: Schema.Boolean,
          /** The heading it stands under. */
          group: Schema.optionalKey(Schema.String),
        }),
      ),
      /** The option chosen now, by its place in `options`, or null when none of these is. */
      chosen: Schema.NullOr(Between(0, 100_000)),
      /** The page has more options than a message holds. The person finds the rest at the computer. */
      cut: Schema.Boolean,
    }),
  ),
});

/** The page's own message over it, or null once it is answered. An alert has no Cancel. */
const Box = Schema.Struct({
  type: Schema.Literal("box"),
  tab: Id,
  box: Schema.NullOr(
    Schema.Struct({
      id: Id,
      kind: Schema.Literals(["alert", "confirm"]),
      message: Schema.String,
      /** The site that says it, which can be another than the page's. One that is unknown has none. */
      site: Schema.optionalKey(Schema.String),
    }),
  ),
});

export const ToWatcher = [Control, Unwatched, InputAnswer, Field, Choices, Box] as const;

// A picture's number, width, height, tab and document, each in 32 bits, and then the JPEG.
const PictureHead = Schema.Struct({
  number: PictureNumber,
  /** The size of what it shows, in the page's own pixels. The JPEG may be smaller. */
  width: Size,
  height: Size,
  tab: Id,
  /** How many pages the tab had opened, so the phone can tell a new page from the same one. */
  document: Between(0, 2 ** 32 - 1),
});
const isPictureHead = Schema.is(PictureHead);
/** A picture as the desktop app's own window hears of it, with its JPEG beside what it shows. */
export const PictureSaid = Schema.Struct({
  type: Schema.Literal("picture"),
  ...PictureHead.fields,
  jpeg: Schema.Uint8Array,
});
const HEAD = 20;

/** A JPEG of the tab the phone watches. */
export interface Picture extends Schema.Schema.Type<typeof PictureHead> {
  readonly type: "picture";
  readonly jpeg: Uint8Array;
}

export function readPicture(bytes: Uint8Array): Option.Option<Picture> {
  if (bytes.length <= HEAD) return Option.none();
  const view = new DataView(bytes.buffer, bytes.byteOffset, HEAD);
  const head = {
    number: view.getUint32(0),
    width: view.getUint32(4),
    height: view.getUint32(8),
    tab: view.getUint32(12),
    document: view.getUint32(16),
  };
  if (!isPictureHead(head)) return Option.none();
  return Option.some({ type: "picture", ...head, jpeg: bytes.subarray(HEAD) });
}

export function writePicture(picture: Picture): Option.Option<Uint8Array> {
  if (!isPictureHead(picture) || picture.jpeg.length === 0) return Option.none();
  const { number, width, height, tab, document } = picture;
  const view = new DataView(new ArrayBuffer(HEAD));
  for (const [at, part] of [number, width, height, tab, document].entries())
    view.setUint32(at * 4, part);
  return Option.some(join(new Uint8Array(view.buffer), picture.jpeg));
}
