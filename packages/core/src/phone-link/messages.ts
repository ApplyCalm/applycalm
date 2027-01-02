// What a phone and the computer say to each other once their connection is encrypted. Each side
// checks what it hears with these schemas, and both sides trust nothing that fails them.
import { Option, Schema } from "effect";
import type { Packed } from "./channel.ts";
import { CvImportTold } from "./cv-import.ts";
import { Application, Between, Id } from "./fields.ts";
import { NewJobs } from "./find-jobs.ts";
import { FromWatcher, type Picture, readPicture, ToWatcher, writePicture } from "./live-tab.ts";
import { PhoneName } from "./phone-name.ts";
import { LinkRefused } from "./refused.ts";

/** The version of these messages this app speaks, and the oldest it still understands. */
export const PROTOCOL = 1;
export const OLDEST_PROTOCOL = 1;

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
const Hosts = Schema.Array(Schema.String.check(Schema.isPattern(/^[\d.:a-f]{2,45}$/i)));
export const Place = Schema.Struct({
  hosts: Hosts.check(Schema.isBetweenLength(1, MOST_HOSTS)),
  port: Between(1, 65_535),
});
export type Place = typeof Place.Type;

/** A key for the server's meeting place (packages/server-contract, meeting.ts). It prints as
 * `<redacted>`. */
const MeetKey = Schema.RedactedFromValue(Schema.String.check(Schema.isPattern(/^[\w-]{43}$/u)));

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
  /** None, with port 0, while it is on no network of its own. A phone hears that only through
   * ApplyCalm's own server, and keeps the place it had. */
  hosts: Hosts.check(Schema.isMaxLength(MOST_HOSTS)),
  port: Between(0, 65_535),
  /** What the computer calls itself. One from before this says only where it is. */
  name: Schema.optionalKey(PhoneName),
  /** The calls it carries out, by name. One from before this carries out `FIRST_CALLS` alone. */
  calls: Schema.optionalKey(Schema.Array(Schema.String)),
  /** Its clock as it says this, in milliseconds. A phone with a wrong clock counts a wait by it. */
  now: Schema.optionalKey(Schema.Int),
  /** What it calls this phone. */
  phone: Schema.optionalKey(PhoneName),
  /** The phone's key for meeting it at ApplyCalm's own server. At `null` the person has that off, and
   * the phone forgets the one it has. It keeps it where nothing is said, as it may still be good. */
  meet: Schema.optionalKey(Schema.NullOr(MeetKey)),
});
/** What a phone hears of the computer that allowed it. */
export type Computer = Omit<typeof Allowed.Type, "type" | "state">;
export type NotAllowed = typeof Waiting.Type | typeof Refused.Type;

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
  "next",
]);

/** What stands ready where no form is filled in, as `Attention` in attention.ts names it. */
export const MadeKind = Schema.Literals(["email", "pack"]);

/** An application as a list names it. */
const Named = Schema.Struct({
  application: Application,
  /** Null until the agent reads the job. */
  company: Schema.NullOr(Schema.String),
  role: Schema.NullOr(Schema.String),
});

/** The applications that wait for the agent, as `WaitingLineSchema` has them for the page. */
const Line = Schema.Struct({
  /** The one the agent works on, or the first of several. */
  running: Schema.NullOr(Named),
  /** The others it works on beside that one. A computer from before leaves them out. */
  alsoRunning: Schema.optionalKey(Schema.Array(Named)),
  /**
   * Start now stops nobody at work. A computer from before leaves it out, and stops the one at work
   * for it.
   */
  sideBySide: Schema.optionalKey(Schema.Literal(true)),
  /** The next to start first. */
  entries: Schema.Array(
    Schema.Struct({
      ...Named.fields,
      why: Schema.Literals(["turn", "forms", "restart"]),
      /**
       * It waits for the agent at work on its website, whose application this names, or null where
       * that one has no name for a phone. Its `why` is "turn", as an older phone app knows no other.
       */
      site: Schema.optionalKey(Schema.NullOr(Named)),
      /** Whether there is room for its page, so the person can start it now. */
      room: Schema.Boolean,
      /** Every place is taken or its website is in use, so Start now only puts it first. */
      first: Schema.optionalKey(Schema.Literal(true)),
      /**
       * The AI account that is to work on it is at its usage limit, so it waits until `at`: the
       * reset where the agent `told` one, and a new try otherwise, or for the end of the try of
       * another application under way. An older computer leaves it out.
       */
      rests: Schema.optionalKey(
        Schema.Struct({
          at: Schema.String,
          told: Schema.Boolean,
          trying: Schema.optionalKey(Schema.Literal(true)),
        }),
      ),
      /**
       * Nobody is signed in to the AI account that is to work on it, so it waits until someone is. A
       * computer from before leaves it out.
       */
      signedOut: Schema.optionalKey(Schema.Literal(true)),
    }),
  ),
});

/** Every application at work and what it waits for, sent whole each time it changes. */
export const NeedsYou = Schema.Struct({
  type: Schema.Literal("needsYou"),
  /** Those that wait on the person. */
  waiting: Schema.Array(
    Schema.Struct({
      ...Named.fields,
      kind: NeedKind,
      /** The same for as long as the same thing waits. */
      key: Schema.String,
      /** Since when it waits, by the computer's clock. Left out where the computer cannot tell. */
      since: Schema.optionalKey(Schema.String),
      /** No call of a phone answers it, so the person does that on the computer. */
      onComputer: Schema.optionalKey(Schema.Literal(true)),
      /** The site to confirm is a job board's or a frame's. A computer from before leaves it out. */
      otherSite: Schema.optionalKey(Schema.Literal(true)),
      /** What stands ready in place of a filled-in form. A computer from before leaves it out. */
      made: Schema.optionalKey(MadeKind),
      /** What a form whose page closed asks first. A computer from before leaves it out. */
      gone: Schema.optionalKey(Schema.Literals(["refill", "site"])),
    }),
  ),
  /** Those that wait for the agent. Left out while none does. */
  line: Schema.optionalKey(Line),
  /** Those that wait for nothing. Left out while there is none. */
  atWork: Schema.optionalKey(
    Schema.Array(
      Schema.Struct({
        ...Named.fields,
        /** The agent works on it now. */
        working: Schema.optionalKey(Schema.Literal(true)),
      }),
    ),
  ),
  /** What is new in the searches for jobs. Left out until something is. */
  newJobs: Schema.optionalKey(NewJobs),
  /** The import of a CV that is open. Left out while none is. */
  cvImport: Schema.optionalKey(CvImportTold),
});
export type NeedsYou = typeof NeedsYou.Type;

/** The desktop's `job:changed`: something about this application is new, so ask for it again. */
export const JobChanged = Schema.Struct({
  type: Schema.Literal("jobChanged"),
  application: Application,
});

/**
 * The tabs of applications, from the desktop's `browser:state`. A tab the person opened for no
 * application stays on the computer: a phone hears neither its name nor its address.
 */
export const BrowserState = Schema.Struct({
  type: Schema.Literal("browserState"),
  tabs: Schema.Array(
    Schema.Struct({
      id: Id,
      application: Application,
      title: Schema.String,
      address: Schema.String,
    }),
  ),
  /** The one on show of each application's tabs, which Back, Forward and Reload move. */
  shown: Schema.Array(
    Schema.Struct({
      tab: Id,
      canGoBack: Schema.Boolean,
      canGoForward: Schema.Boolean,
      loading: Schema.Boolean,
      /** Why its last page did not open, as Chromium names it. */
      failed: Schema.optionalKey(Schema.String),
      /** Set while its page crashed and has not loaded again. */
      crashed: Schema.optionalKey(Schema.Literal(true)),
    }),
  ),
});
export type BrowserState = typeof BrowserState.Type;

/** The calls of a computer that does not name its own yet. A newer call never goes here. */
export const FIRST_CALLS = [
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
  "moveApplication",
  "moveInLine",
  "startWaiting",
  "goOnWithLine",
] as const;

/**
 * What a phone may ask for, by the name the desktop's page uses. A name that is not here does not
 * exist for a phone, and one the computer does not know ends the connection there. So a phone asks
 * only for what the computer says it carries out, which is its own list (phone-calls.ts).
 */
export const CallName = Schema.Literals([
  ...FIRST_CALLS,
  "listApplications",
  "startJob",
  "renamePhone",
  "openAskedSite",
  "listCvs",
  "cvToEdit",
  "cvPicture",
  "saveCv",
  "chooseCvSent",
  "addCvOwnFile",
  "removeCv",
  "addNewCvFile",
  "getCvImport",
  "readCvImport",
  "stopCvImport",
  "dropCvImport",
  "saveCvImport",
  "getProfile",
  "profileRow",
  "saveContact",
  "savePreferences",
  "saveJob",
  "saveJobWork",
  "saveEntry",
  "saveStudy",
  "saveCertification",
  "removeFromProfile",
  "listLooks",
  "getLook",
  "lookAgain",
  "stopLook",
  "sayNo",
  "seeLook",
  "startChosen",
  "setNotices",
  "setLooking",
  "confirmPlace",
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

/** Take this phone off the computer's list, as its person pressed Cancel just after Allow. A computer
 * from before this message ends the connection, which the phone is about to do as well. */
const Unpair = Schema.Struct({ type: Schema.Literal("unpair") });

/**
 * The computer counts, and the phone says each number back at once. The channel keeps its order, so
 * whatever the phone says after number 5 was said after 5 left the computer. A server that holds a
 * press back cannot make it look new. Only the connections through ApplyCalm's own server have it.
 */
const Beat = Schema.Struct({ type: Schema.Literal("beat"), number: Id });

/** The phone keeps `meet` of the last welcome. Once the computer says the same it waits there, and
 * the phone forgets the key it had before. */
const MeetKept = Schema.Struct({ type: Schema.Literal("meetKept"), key: MeetKey });

/** Everything a phone may say once the person allowed it. */
const FromPhone = Schema.Union([PairAsk, Call, Unpair, Beat, MeetKept, ...FromWatcher]);
export type FromPhone = typeof FromPhone.Type;

const Words = Schema.Union([
  Waiting,
  Refused,
  Allowed,
  NeedsYou,
  JobChanged,
  BrowserState,
  Answer,
  Beat,
  MeetKept,
  ...ToWatcher,
]);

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

export function readFromComputer(packed: Packed): FromComputer {
  if (packed.kind === "json") return words.read(packed);
  return Option.getOrThrowWith(readPicture(packed.bytes), refused);
}

export function writeFromComputer(message: FromComputer): Packed {
  if (message.type !== "picture") return words.write(message);
  return { kind: "picture", bytes: Option.getOrThrowWith(writePicture(message), miswritten) };
}
