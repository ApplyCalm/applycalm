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
  /**
   * What the language joins to the end of a word, as Turkish does "my" and "of", one list for each
   * place after the word. A private phrase counts with any of them.
   */
  readonly endings?: readonly string[];
  /** The letters at a word's end that such an ending may take the place of, as "o" in "heslem". */
  readonly drops?: string;
  /** What the language joins before a word, as Hebrew does "and", "the" and "in". */
  readonly starts?: string;
  /** Words the language puts between two of a phrase's, as Bulgarian does "your". */
  readonly inserts?: string;
  /** Words of asking around a name, as "please enter your" is. */
  readonly asking: string;
  /** The first words of a button that goes to a form's next step. */
  readonly next: string;
  /** The first words of a button that adds a part to a form. */
  readonly add?: string;
  /** The last words of such a button, where the verb ends the name. */
  readonly addLast?: string;
  /** Verbs that save what the form holds, which may stand before those of a step. */
  readonly saves: string;
  /** Other words that may stand before those of a step, as "and" and "go to" do. */
  readonly before: string;
  /** Other words the name of a step may hold, as "step", "page", "section" and "of" are. */
  readonly parts: string;
  /** What a form adds a part for, as "experience" and "another language". */
  readonly things: string;
  /** Words that send an application or end it. */
  readonly sends: string;
  /** Other words that make a press the person's: to sign in, agree or pay. */
  readonly refuses: string;
  /** What a file is, as "file", "CV" and "letter", which make a press the person's too. */
  readonly files: string;
  /** Those of `sends` a control may say for "upload" beside a file, as "Enviar CV" does. */
  readonly gives?: string;
  /** An application, its form and its sending, as nouns, which make a press the person's too. */
  readonly applications: string;
  /** Words that join two things a control does, as "and" does. */
  readonly and: string;
}

/** The phrases of one list of a table. */
export const phrasesOf = (list: string | undefined): string[] =>
  (list ?? "")
    .split(",")
    .map((phrase) => phrase.trim())
    .filter((phrase) => phrase !== "");
