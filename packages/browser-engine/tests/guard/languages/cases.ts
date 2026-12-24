// The tests of one language's words. Each line holds what labels mean, in English, then labels a
// form may show, so a person who reads the language can check each one. "A < B" is a field named A
// in a group named B.
import assert from "node:assert/strict";
import { test } from "node:test";
import { alsoSends } from "../../../src/guard/files.ts";
import { fold } from "../../../src/guard/fold.ts";
import { type LanguageWords, phrasesOf } from "../../../src/guard/languages/shape.ts";
import { bent, finderOf, isWhole, onlyOf } from "../../../src/guard/phrases.ts";
import { isSensitive } from "../../../src/guard/sensitive.ts";
import { namesSending } from "../../../src/guard/sends.ts";
import { namesStep } from "../../../src/guard/steps.ts";

export interface LanguageCases {
  /** Fields only the person fills. */
  readonly personal: readonly string[];
  /** Fields the agent may fill. */
  readonly ordinary: readonly string[];
  /** Buttons that go to the next step or add a part to the form. */
  readonly steps: readonly string[];
  /** Buttons that send a file, which the agent never presses and whose file field it may fill. */
  readonly uploads: readonly string[];
  /** Buttons only the person presses. */
  readonly persons: readonly string[];
  /** Of those, the ones that send the application. */
  readonly sends: readonly string[];
}

interface Case {
  readonly meaning: string;
  readonly label: string;
}

const casesOf = (lines: readonly string[]): Case[] =>
  lines.flatMap((line) => {
    const [meaning = "", labels = ""] = line.split(": ");
    return labels.split(" | ").map((label) => ({ meaning, label }));
  });

/** The text field a label names, in its group when it has one. */
function fieldOf(label: string) {
  const [name = "", group] = label.split(" < ");
  return { name, role: "textbox", groups: group === undefined ? [] : [group] };
}

/** The phrases of `lists` that no label of `cases` shows, so no phrase stands without a test. */
function unshown(words: LanguageWords, lists: readonly string[], cases: readonly Case[]): string[] {
  const texts = cases.flatMap(({ label }) => label.split(" < ")).map(fold);
  return lists.flatMap(phrasesOf).filter((text) => {
    const phrase = { text, unspaced: words.unspaced === true };
    const each = bent(words, [phrase]);
    const found = isWhole(phrase) ? onlyOf(each, []) : finderOf(each);
    return !texts.some(found);
  });
}

export function testLanguage(words: LanguageWords, cases: LanguageCases): void {
  const { language } = words;
  const [personal, ordinary] = [casesOf(cases.personal), casesOf(cases.ordinary)];
  const [steps, sends] = [casesOf(cases.steps), casesOf(cases.sends)];
  const uploads = casesOf(cases.uploads);
  const persons = [...casesOf(cases.persons), ...uploads, ...sends];

  for (const { meaning, label } of personal)
    void test(`${language}: "${label}" is "${meaning}", which only the person fills`, () => {
      assert.equal(isSensitive(fieldOf(label)), true);
    });
  for (const { meaning, label } of ordinary)
    void test(`${language}: "${label}" is "${meaning}", which the agent may fill`, () => {
      assert.equal(isSensitive(fieldOf(label)), false);
    });
  for (const { meaning, label } of steps)
    void test(`${language}: "${label}" is "${meaning}", which goes a step on`, () => {
      assert.equal(namesStep(label), true);
    });
  for (const { meaning, label } of persons)
    void test(`${language}: "${label}" is "${meaning}", which only the person presses`, () => {
      assert.equal(namesStep(label), false);
    });
  for (const { meaning, label } of sends)
    void test(`${language}: a button that says "${label}" is "${meaning}", which sends`, () => {
      assert.equal(namesSending(label, "button"), true);
    });
  for (const { meaning, label } of uploads)
    void test(`${language}: "${label}" is "${meaning}", whose file field the agent may fill`, () => {
      assert.equal(alsoSends(label), false);
      assert.equal(namesSending(label, "button"), true);
    });
  void test(`${language}: every phrase of the table has a label here`, () => {
    const { personal: kinds, documents, numbers, next, add = "", addLast = "", before } = words;
    const {
      sends: sending,
      refuses,
      saves,
      parts,
      things,
      files,
      gives = "",
      applications,
    } = words;
    assert.deepEqual(unshown(words, [...kinds, documents, numbers], personal), []);
    assert.deepEqual(unshown(words, [next, add, addLast, before, parts, things], steps), []);
    assert.deepEqual(unshown(words, [saves], [...steps, ...persons]), []);
    assert.deepEqual(unshown(words, [sending, refuses, files, applications], persons), []);
    assert.deepEqual(unshown(words, [gives], uploads), []);
  });
}
