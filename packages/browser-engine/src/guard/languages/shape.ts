// The shape every language's table has (ARCHITECTURE §4.4). A table holds phrases with commas
// between them, as that language writes them. A "*" at a word's end stands for any ending, and one
// at its start for what the language glues before it. A "=" before a phrase counts it only as a
// whole name. Case, accents and marks make no difference (fold.ts).

export interface LanguageWords {
  /** The language's name in English. */
  readonly language: string;
  /** Whether the language writes its words without spaces, so a phrase counts wherever it stands. */
  readonly unspaced?: true;
  /** A government ID, a date of birth, bank details, a password or a code, each kind on a line. */
  readonly personal: readonly string[];
  /** Short names of a country's own numbers, which count only in capitals, as "DNI" does. */
  readonly capitals?: string;
  /** Documents whose number is private, though the word alone is not. */
  readonly documents: string;
  /** An account and a card, in the forms that stand beside a word for a number. */
  readonly accounts: string;
  /** Words for a number, as they stand beside a document or an account. */
  readonly numbers: string;
  /** Words that name one part of an answer, as "day" and "year" do. */
  readonly parts: string;
  /** Words of asking around a name, as "please enter your" is. */
  readonly asking: string;
  /** What says only how to answer, as "select" and "your answer" do. */
  readonly answering: string;
  /** The first words of a button that goes to a form's next step. */
  readonly next: string;
  /** The first words of a button that adds a part to a form. */
  readonly add?: string;
  /** The last words of such a button, where the verb ends the name. */
  readonly addLast?: string;
  /** Words that may stand before those of a step, as "save and" does. */
  readonly before: string;
  /** Words that send an application or end it. */
  readonly sends: string;
  /** Other words that make a press the person's: to sign in, agree, pay or open a file. */
  readonly refuses: string;
  /** Words that join two things a control does, as "and" does. */
  readonly and: string;
}

/** The phrases of one list of a table. */
export const phrasesOf = (list: string | undefined): string[] =>
  (list ?? "")
    .split(",")
    .map((phrase) => phrase.trim())
    .filter((phrase) => phrase !== "");
