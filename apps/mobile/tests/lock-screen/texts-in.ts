import { lockScreenTexts } from "../../src/lock-screen/words.ts";
import type { Language } from "../../src/languages.ts";
import { wordsIn } from "../../src/words.ts";

/** The lock screen's texts in `language`, with a plain word for the only thing the tests wait for. */
export const textsIn = (language: Language) =>
  lockScreenTexts(language, wordsIn(language).t, { question: "says question" });
