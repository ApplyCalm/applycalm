import type { TFunction } from "i18next";
import { agoOf, agoShort, changedWords, waitingWords } from "../ago.ts";
import type { Language } from "../languages.ts";
import type { RowTime } from "./ApplicationRow.tsx";

interface Times {
  /** When the computer says it was. A computer that cannot tell leaves it out. */
  readonly at: string | undefined;
  /** The computer's time now. Undefined where the phone cannot be sure of it. */
  readonly now: number | undefined;
  readonly language: Language;
}

function timeOf(t: TFunction, { at, now, language }: Times, words: typeof changedWords) {
  if (at === undefined || now === undefined) return undefined;
  const ago = agoOf(Date.parse(at), now);
  return { short: agoShort(t, ago, language), spoken: words(t, ago, language) };
}

/** Since when an application waits for the person. */
export const waitingTime = (t: TFunction, times: Times): RowTime | undefined =>
  timeOf(t, times, waitingWords);

/** When an application last changed. */
export const changedTime = (t: TFunction, times: Times): RowTime | undefined =>
  timeOf(t, times, changedWords);
