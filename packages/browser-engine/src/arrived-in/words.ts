// What a language's table holds for telling that an application arrived (../arrived-in.ts). Each
// value is the source of a pattern, over letters as `folded` writes them: small, with one form of
// each letter, words parted by one space and no sentence marks.
import type { GoesOn } from "./goes-on.ts";

export interface ArrivedWords extends GoesOn {
  /** A whole sentence that says plainly that the application is with the employer. */
  readonly says: string;
  /** What may stand before it, as words of thanks do. A greeting may name the person after it. */
  readonly leads: string;
  readonly greets?: string;
  /** The word before the employer's name, which may end it in letters that have capitals. */
  readonly at?: string;
  /** The whole name of a button that sends the form, of one that applies, and of one that moves on. */
  readonly sends: string;
  readonly applies: string;
  readonly moves: string;
  /** Words that say no, and words for sent and received. A sentence with both denies it. */
  readonly not?: string;
  readonly got?: string;
  /** Words anywhere that say something failed, is unfinished, is a draft or still waits. */
  readonly denies: string;
  /** What tells of trouble that came, in one part of a sentence. */
  readonly trouble: string;
  /** What tells that the application, and no mail about it, is on its way still. */
  readonly stillSends: string;
  /** Words before `trouble`, or in it, that make it one that may come, or none. */
  readonly mayCome: string;
  /** The same right after it, with the space between them, where the language puts them there. */
  readonly mayEnd?: string;
  /** A whole line that names a step of hiring, or a list of what the person sent before. */
  readonly alone: string;
  /** Whether the language writes its words with no space between them. */
  readonly joined?: true;
  /** Whether pages write it in Cyrillic too, which is read as the Latin letters of the table. */
  readonly cyrillic?: true;
}
