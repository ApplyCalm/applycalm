// The messages of the live tab: each one reads back as it was written, and what holds less, more or
// something else is refused. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Packed } from "../../src/phone-link/channel.ts";
import { Became } from "../../src/phone-link/live-tab.ts";
import {
  CallName,
  type FromComputer,
  type FromPhone,
  readFromComputer,
  readFromPhone,
  writeFromComputer,
  writeFromPhone,
} from "../../src/phone-link/messages.ts";
import { refusedAs, utf8 } from "./two-sides.ts";

const packed = (value: unknown): Packed => ({ kind: "json", bytes: utf8(JSON.stringify(value)) });
const on = { id: 7, tab: 3, picture: 12 };

const INPUTS: readonly FromPhone[] = [
  { type: "tap", ...on, x: 0, y: 640 },
  { type: "scroll", ...on, x: 5, y: 5, byX: 0, byY: -300 },
  { type: "key", ...on, key: "Enter" },
  { type: "text", ...on, text: "はじめまして" },
  { type: "choose", id: 7, tab: 3, list: 1, option: 0 },
  { type: "answerBox", id: 7, tab: 3, box: 1, ok: false },
];
const WATCH: FromPhone = { type: "watch", tab: 3, width: 390, height: 700 };
const FROM_PHONE: readonly FromPhone[] = [
  WATCH,
  { type: "unwatch" },
  { type: "seen", picture: 1 },
  ...INPUTS,
];

const FROM_COMPUTER: readonly FromComputer[] = [
  { type: "control", tab: 3, yours: true, locked: null },
  { type: "control", tab: 3, yours: false, locked: "ownSetup" },
  { type: "control", tab: 3, yours: true, locked: "pointing" },
  { type: "unwatched", tab: 3 },
  { type: "field", tab: 3, takesText: true },
  { type: "field", tab: 3, takesText: true, password: true },
  { type: "choices", tab: 3, list: null },
  {
    type: "choices",
    tab: 3,
    list: { id: 1, options: [{ label: "London", disabled: false }], chosen: null, cut: true },
  },
  {
    type: "choices",
    tab: 3,
    list: {
      id: 2,
      options: [{ label: "Leeds", disabled: true, group: "North" }],
      chosen: 0,
      cut: false,
    },
  },
  { type: "box", tab: 3, box: { id: 1, kind: "confirm", message: "Leave this page?" } },
  { type: "input", id: 9, became: "sent", kept: false },
  { type: "box", tab: 3, box: { id: 2, kind: "alert", message: "Hi", site: "ads.example" } },
  { type: "box", tab: 3, box: null },
  ...Became.literals.map((became) => ({ type: "input", id: 7, became }) as const),
];

void test("each message of the live tab reads back as it was written", () => {
  for (const message of FROM_PHONE)
    assert.deepEqual(readFromPhone(writeFromPhone(message)), message);
  for (const message of FROM_COMPUTER)
    assert.deepEqual(readFromComputer(writeFromComputer(message)), message);
});

void test("an input or a watch that leaves out any of its parts is refused", () => {
  for (const input of [...INPUTS, WATCH])
    for (const part of Object.keys(input).filter((name) => name !== "type")) {
      const { [part]: _, ...rest } = Object.fromEntries(Object.entries(input));
      assert.throws(() => readFromPhone(packed(rest)), refusedAs("notUnderstood"), part);
    }
});

void test("an input that is none of a person's finger or keyboard is refused", () => {
  const tap = { type: "tap", ...on, x: 1, y: 1 };
  for (const wrong of [
    { ...tap, id: 0 },
    { ...tap, picture: 0 },
    { ...tap, x: -1 },
    { ...tap, y: 0.5 },
    { ...tap, x: 1e9 },
    { type: "key", ...on, key: "F5" },
    { type: "text", ...on, text: "" },
    { type: "text", ...on, text: "a".repeat(4001) },
    { type: "choose", id: 7, tab: 3, list: 1, option: -1 },
    { type: "answerBox", id: 7, tab: 3, box: 1, ok: "yes" },
    { type: "watch", tab: 3, width: 0, height: 700 },
  ])
    assert.throws(() => readFromPhone(packed(wrong)), refusedAs("notUnderstood"));
});

void test("a phone names the tab it watches, and has no call that shows one by its place", () => {
  assert.deepEqual(
    CallName.literals.filter((name) => name.includes("Tab")),
    [],
  );
});

void test("a picture reads back with all its head says, and a broken one is refused", () => {
  const picture: FromComputer = {
    type: "picture",
    number: 2 ** 32 - 1,
    width: 390,
    height: 700,
    tab: 3,
    document: 0,
    jpeg: Uint8Array.of(0xff, 0xd8, 0xff),
  };
  const sent = writeFromComputer(picture);
  assert.deepEqual(readFromComputer(sent), picture);
  // The bytes can lie anywhere in a longer buffer, as a part of a frame does.
  const inside = Uint8Array.of(9, 9, 9, ...sent.bytes, 9).subarray(3, -1);
  assert.deepEqual(readFromComputer({ kind: "picture", bytes: inside }), picture);
  for (const bytes of [
    // The head alone, and less than that.
    sent.bytes.subarray(0, 20),
    sent.bytes.subarray(0, 19),
    new Uint8Array(),
    // Number 0, a width of 0 and tab 0.
    new Uint8Array(30),
    sent.bytes.with(6, 0).with(7, 0),
    sent.bytes.with(15, 0),
  ])
    assert.throws(() => readFromComputer({ kind: "picture", bytes }), refusedAs("notUnderstood"));
  for (const wrong of [{ number: 0 }, { tab: 0 }, { document: -1 }, { jpeg: new Uint8Array() }])
    assert.throws(() => writeFromComputer({ ...picture, ...wrong }), /own schema/);
});
