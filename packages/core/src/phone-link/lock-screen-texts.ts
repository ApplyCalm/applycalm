// The words of the lock screen, as a phone hands them to its computer. While the app is closed the
// computer then says there what the app itself would, in a language it need not know itself.
import { Schema } from "effect";
import type { LockScreenWords } from "./lock-screen.ts";
import { needLines } from "./need-lines.ts";

const MOST_LETTERS = 120;
export const [NAME, COUNT] = ["{{name}}", "{{n}}"] as const;

const Text = Schema.String.check(Schema.isBetweenLength(1, MOST_LETTERS));
const Naming = Text.check(Schema.isIncluding(NAME));

/** A text for each plural form of the phone's language, by the names that `Intl.PluralRules` has. */
const Counted = Schema.StructWithRest(Schema.Struct({ other: Text }), [
  Schema.Record(Schema.String, Text),
]);

export const LockScreenTexts = Schema.Struct({
  fromRight: Schema.Boolean,
  newApplication: Text,
  working: Text,
  old: Text,
  needsName: Naming,
  worksName: Naming,
  needs: Counted,
  works: Counted,
  more: Counted,
  /** What each thing that waits asks of the person, by its line (need-lines.ts). */
  says: Schema.Record(Schema.String, Text),
});
export type LockScreenTexts = typeof LockScreenTexts.Type;

// A function gives the name, as a `$` in a text that takes a place would mean something.
const naming = (text: string) => (name: string) => text.replace(NAME, () => name);

/** The words of a phone whose app speaks `language`. */
export function wordsFrom(language: string, texts: LockScreenTexts): LockScreenWords {
  const rules = new Intl.PluralRules(language);
  const counting = (forms: LockScreenTexts["needs"]) => (count: number) =>
    (forms[rules.select(count)] ?? forms.other).replace(COUNT, String(count));
  const { fromRight, newApplication, working, old, says } = texts;
  return {
    fromRight,
    newApplication,
    working,
    old,
    needsName: naming(texts.needsName),
    worksName: naming(texts.worksName),
    needs: counting(texts.needs),
    works: counting(texts.works),
    more: counting(texts.more),
    says: (need) => says[needLines(need)[0] ?? need.kind],
  };
}
