// The tests of one language's words. Each line holds what labels mean, in English, then labels a
// form may show, so a person who reads the language can check each one. "A < B" is a field named A
// in a group named B.
import assert from "node:assert/strict";
import { test } from "node:test";
import { alsoSends } from "../../../src/guard/files.ts";
import { fold, type Folded } from "../../../src/guard/fold.ts";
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

const privateField = (label: string) => isSensitive(fieldOf(label));
const sendingButton = (label: string) => namesSending(label, "button");

function checkLabels(
  name: string,
  cases: readonly Case[],
  read: (label: string) => boolean,
  expected: boolean,
): void {
  void test(name, () => {
    const wrong = cases.filter(({ label }) => read(label) !== expected);
    assert.deepEqual(wrong, []);
  });
}

const textsOf = (cases: readonly Case[]) =>
  [...new Set(cases.flatMap(({ label }) => label.split(" < ")))].map(fold);

/** The phrases of `lists` that no label shows, so no phrase stands without a test. */
function unshown(
  words: LanguageWords,
  lists: readonly string[],
  texts: readonly Folded[],
): string[] {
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
  const persons = [...casesOf(cases.persons), ...sends];

  checkLabels(`${language}: fields only the person fills`, personal, privateField, true);
  checkLabels(`${language}: fields the agent may fill`, ordinary, privateField, false);
  checkLabels(`${language}: buttons that go a step on`, steps, namesStep, true);
  checkLabels(
    `${language}: buttons only the person presses`,
    [...persons, ...uploads],
    namesStep,
    false,
  );
  checkLabels(
    `${language}: buttons that send a file or application`,
    [...sends, ...uploads],
    sendingButton,
    true,
  );
  checkLabels(`${language}: uploads that send no application`, uploads, alsoSends, false);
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
    const advancing = textsOf(steps);
    const uploading = textsOf(uploads);
    const held = [...textsOf(persons), ...uploading];
    assert.deepEqual(unshown(words, [...kinds, documents, numbers], textsOf(personal)), []);
    assert.deepEqual(unshown(words, [next, add, addLast, before, parts, things], advancing), []);
    assert.deepEqual(unshown(words, [saves], [...advancing, ...held]), []);
    assert.deepEqual(unshown(words, [sending, refuses, files, applications], held), []);
    assert.deepEqual(unshown(words, [gives], uploading), []);
  });
}
