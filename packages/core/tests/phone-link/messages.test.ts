// The messages themselves: each one reads back as it was written, and what is no message of this
// app is refused without a word of what it held. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { inspect } from "node:util";
import { Redacted } from "effect";
import type { AttentionKind } from "../../src/attention.ts";
import type { Packed } from "../../src/phone-link/channel.ts";
import {
  CallName,
  checkHello,
  type FromComputer,
  type FromPhone,
  NeedKind,
  OUR_HELLO,
  PROTOCOL,
  readFromComputer,
  readFromPhone,
  readPairAsk,
  writeFromComputer,
  writeFromPhone,
} from "../../src/phone-link/messages.ts";
import { refusedAs, utf8 } from "./two-sides.ts";

const packed = (value: unknown): Packed => ({ kind: "json", bytes: utf8(JSON.stringify(value)) });
const CODE = "AbCdEfGhIjKlMnOpQr_-12";
const PLACE = { hosts: ["192.168.1.20", "fd7a:115c:a1e0::5"], port: 47_321 };

const FROM_PHONE: readonly FromPhone[] = [
  { type: "unwatch" },
  { type: "text", id: 4, tab: 3, picture: 12, text: "من أول مارس" },
  { type: "call", id: 1, name: "getJob", input: "42" },
  { type: "call", id: 2, name: "goBack" },
  { type: "unpair" },
  { type: "beat", number: 7 },
];

const WAITING = { application: "42", company: "Kestrel Maps", role: null, key: "site:7" };
const LEDGER = { application: "43", company: "Ledger Hill", role: "Bookkeeper" };
const NEW = { application: "44", company: null, role: null };
const FROM_COMPUTER: readonly FromComputer[] = [
  { type: "pair", state: "waiting", digits: "004210" },
  { type: "pair", state: "refused" },
  { type: "pair", state: "allowed", ...PLACE },
  { type: "pair", state: "allowed", ...PLACE, name: "Mina’s Mac" },
  { type: "pair", state: "allowed", ...PLACE, calls: ["getJob", "aCallOfLater"] },
  { type: "pair", state: "allowed", ...PLACE, now: 1_798_200_000_000, phone: "هاتف رنا" },
  { type: "pair", state: "allowed", hosts: [], port: 0 },
  { type: "beat", number: 7 },
  { type: "needsYou", waiting: [{ ...WAITING, kind: "site" }] },
  { type: "needsYou", waiting: [{ ...WAITING, kind: "site", since: "2026-12-25T08:00:00.000Z" }] },
  {
    type: "needsYou",
    waiting: [],
    line: {
      running: LEDGER,
      alsoRunning: [NEW],
      sideBySide: true,
      entries: [{ ...NEW, why: "forms", room: false }],
    },
    atWork: [{ ...LEDGER, working: true }, NEW],
  },
  { type: "jobChanged", application: "42" },
  {
    type: "browserState",
    tabs: [{ id: 3, application: "42", title: "Apply", address: "https://kestrel.example/apply" }],
    shown: [{ tab: 3, canGoBack: true, canGoForward: false, loading: false }],
  },
  { type: "browserState", tabs: [], shown: [] },
  { type: "control", tab: 3, yours: false, locked: null },
  { type: "answer", id: 1, done: true, value: { company: "Kestrel Maps" } },
  { type: "answer", id: 2, done: false },
];

void test("each message reads back as it was written", () => {
  for (const message of FROM_PHONE)
    assert.deepEqual(readFromPhone(writeFromPhone(message)), message);
  for (const message of FROM_COMPUTER)
    assert.deepEqual(readFromComputer(writeFromComputer(message)), message);
});

void test("a phone app leaves out what a later computer says beside what it knows", () => {
  const allowed = { type: "pair", state: "allowed", ...PLACE };
  const row = { ...WAITING, kind: "site" };
  for (const [heard, later] of [
    [allowed, { ...allowed, ofLater: 1 }],
    [
      { type: "needsYou", waiting: [row] },
      { type: "needsYou", waiting: [{ ...row, ofLater: "x" }], ofLater: [] },
    ],
  ])
    assert.deepEqual(readFromComputer(packed(later)), heard);
});

void test("a code and a name arrive, and the code does not print", () => {
  const ask = { type: "pair" as const, code: Redacted.make(CODE), name: "Rana's phone" };
  for (const read of [readPairAsk, readFromPhone]) {
    const heard = read(writeFromPhone(ask));
    assert(heard.type === "pair");
    assert.equal(Redacted.value(heard.code), CODE);
    assert.equal(heard.name, ask.name);
    assert(!`${inspect(heard, { depth: 9 })}${JSON.stringify(heard)}`.includes(CODE));
  }
});

void test("a key for the server's meeting place arrives, and does not print", () => {
  const key = Redacted.make("k".repeat(43));
  const allowed = { type: "pair", state: "allowed", ...PLACE, meet: key } as const;
  const kept = { type: "meetKept", key } as const;
  const [welcome, back] = [allowed, kept].map((message) =>
    readFromComputer(writeFromComputer(message)),
  );
  const said = readFromPhone(writeFromPhone(kept));
  assert(welcome?.type === "pair" && welcome.state === "allowed");
  assert(welcome.meet !== undefined && welcome.meet !== null);
  assert(back?.type === "meetKept" && said.type === "meetKept");
  for (const heard of [welcome.meet, back.key, said.key])
    assert.equal(Redacted.value(heard), "k".repeat(43));
  assert(!inspect([welcome, back, said], { depth: 9 }).includes("kkk"));
  const none = readFromComputer(writeFromComputer({ ...allowed, meet: null }));
  assert(none.type === "pair" && none.state === "allowed" && none.meet === null);
});

const named = (name: string) => () => readPairAsk(packed({ type: "pair", code: CODE, name }));

// Two people joined into one emoji by U+200D, which shows nothing when it stands alone.
const JOINED = String.fromCodePoint(0x1f469, 0x200d, 0x1f4bb);

void test("a phone's name that could disguise itself beside Allow is refused", () => {
  for (const name of ["هاتف رنا", "Rana’s 📱", JOINED]) assert.equal(named(name)().name, name);
  const marks = [0x00, 0x0a, 0x85, 0x2028, 0x202e, 0x2066].map((code) =>
    String.fromCodePoint(code),
  );
  // Each of these shows nothing, so the person would see no name at all.
  const blanks = [
    [0x200b],
    [0x200f, 0x20, 0x200e],
    [0x061c],
    [0x3164],
    [0x2800],
    [0xfe0f],
    [0xe0041],
  ];
  for (const name of [
    "",
    "  ",
    "a".repeat(61),
    ...marks.map((mark) => `Rana${mark}phone`),
    ...blanks.map((codes) => String.fromCodePoint(...codes)),
  ])
    assert.throws(named(name), refusedAs("notUnderstood"));
});

void test("before the person allows a phone, only a code and a name are understood", () => {
  for (const message of FROM_PHONE)
    assert.throws(() => readPairAsk(writeFromPhone(message)), refusedAs("notUnderstood"));
});

void test("what is no message of the phone's is refused", () => {
  for (const wrong of [
    null,
    [],
    {},
    { type: "deleteApplication", application: "42" },
    { type: "call", id: 1, name: "deleteApplication", input: "42" },
    { type: "call", id: 0, name: "getJob" },
    { type: "pair", code: `${CODE}x`, name: "Rana" },
    { type: "needsYou", waiting: [] },
    { type: "beat", number: 0 },
    { type: "meetKept", key: "short" },
  ])
    assert.throws(() => readFromPhone(packed(wrong)), refusedAs("notUnderstood"));
  const asPicture: Packed = { kind: "picture", bytes: writeFromPhone({ type: "unwatch" }).bytes };
  assert.throws(() => readFromPhone(asPicture), refusedAs("notUnderstood"));
  const halfLetter: Packed = { kind: "json", bytes: Uint8Array.of(0x22, 0xd9, 0x22) };
  assert.throws(() => readFromPhone(halfLetter), refusedAs("notUnderstood"));
});

const caught = (run: () => unknown): unknown => {
  try {
    run();
  } catch (error) {
    return error;
  }
  return assert.fail("Nothing was refused.");
};

void test("a refusal and a failed write say nothing of what the message held", () => {
  const secret = "Rana Haddad earns 60000";
  const errors = [
    caught(() => readFromPhone({ kind: "json", bytes: utf8(`{"type":"text","text":"${secret}`) })),
    caught(() => readFromPhone(packed({ type: "text", text: secret }))),
    caught(() => readFromComputer(packed({ type: "needsYou", waiting: [secret] }))),
    caught(() => writeFromPhone({ type: "text", id: 1, tab: 0, picture: 1, text: secret })),
    caught(() =>
      writeFromComputer({ type: "box", tab: 0, box: { id: 1, kind: "alert", message: secret } }),
    ),
  ];
  for (const error of errors) {
    const shown = `${inspect(error, { depth: 9, showHidden: true })}${JSON.stringify(error)}`;
    assert(!/Rana|Haddad|60000/.test(shown), shown);
  }
});

void test("words that are not UTF-8 are refused, and never read as other words", () => {
  const { kind, bytes } = writeFromPhone({
    type: "text",
    id: 1,
    tab: 3,
    picture: 1,
    text: "RanaX",
  });
  const at = bytes.indexOf("X".charCodeAt(0));
  assert.throws(
    () => readFromPhone({ kind, bytes: bytes.with(at, 0xff) }),
    refusedAs("notUnderstood"),
  );
});

void test("the older app is told to update when the newer one no longer understands it", () => {
  assert.equal(checkHello(OUR_HELLO, "phone"), undefined);
  const newer = { type: "hello", protocol: PROTOCOL + 5, oldest: PROTOCOL, extra: "new" };
  assert.equal(checkHello(packed(newer), "phone"), undefined);
  const tooNew = packed({ ...newer, oldest: PROTOCOL + 1 });
  assert.throws(() => checkHello(tooNew, "phone"), refusedAs("updateComputer"));
  assert.throws(() => checkHello(tooNew, "computer"), refusedAs("updatePhone"));
  for (const wrong of [{ ...newer, protocol: 0 }, { type: "unwatch" }])
    assert.throws(() => checkHello(packed(wrong), "phone"), refusedAs("notUnderstood"));
});

void test("the phone hears of every kind of need the desktop knows", () => {
  const kinds: Record<AttentionKind, true> = {
    question: true,
    approval: true,
    site: true,
    fit: true,
    cvChanges: true,
    helper: true,
    form: true,
    ready: true,
    agent: true,
    failed: true,
    next: true,
  };
  assert.deepEqual([...NeedKind.literals].toSorted(), Object.keys(kinds).toSorted());
});

/** What a phone may do all the same: remove a CV or a part of the profile, by the owner's word of
 * 2026-12-27, and read the profile, by the one of 2026-12-26. */
const MAY: readonly string[] = ["removeCv", "removeFromProfile", "getProfile", "profileRow"];

void test("a phone's calls hold none that deletes, sets up or pairs, but for CVs and the profile", () => {
  const wrong = CallName.literals.filter(
    (name) =>
      !MAY.includes(name) &&
      /delete|remove|setting|provider|profile|pair|allow|export|restore/i.test(name),
  );
  assert.deepEqual(wrong, []);
});
