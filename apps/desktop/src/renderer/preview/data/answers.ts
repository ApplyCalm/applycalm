// Made-up: the answers Maya saved on question cards, for the Saved answers page. Each one answers
// what her profile does not, such as a salary or a start date, in the language its form asked in.
// Drawn on 2026-12-03 while the owner was away (PROGRESS, Questions 17).
import type { SavedAnswer } from "../../../shared/answers.ts";

const at = (month: number, day: number, hours: number, minutes: number) =>
  new Date(2026, month - 1, day, hours, minutes).toISOString();

/** Every saved answer, the one changed last first. */
export const SAVED_ANSWERS: readonly SavedAnswer[] = [
  {
    id: "start",
    question: "When could you start?",
    answer: "From 1 February 2027, or sooner if my current team agrees.",
    language: "en",
    changedAt: at(12, 1, 9, 40),
  },
  {
    id: "salary-dubai",
    question: "ما الراتب الشهري الذي تتوقعه؟",
    answer: "بين ٣٠ ألفًا و٣٥ ألف درهم في الشهر، بحسب بقية المزايا.",
    language: "ar",
    changedAt: at(11, 29, 18, 10),
  },
  {
    id: "relocate",
    question: "هل أنت مستعد للانتقال إلى دبي؟",
    answer: "نعم، أستطيع الانتقال خلال شهرين من قبول العرض.",
    language: "ar",
    changedAt: at(11, 29, 18, 5),
  },
  {
    id: "salary",
    question: "What are your salary expectations?",
    answer: "£80,000 to £90,000 a year, depending on the whole package.",
    language: "en",
    changedAt: at(11, 27, 16, 20),
  },
  {
    id: "office",
    question: "How many days a week can you work from an office?",
    answer: "Up to three days a week in London. Further away, one or two.",
    language: "en",
    changedAt: at(11, 26, 11, 15),
  },
  {
    id: "accessibility",
    question: "Tell us about your experience with accessibility.",
    answer:
      "I led the accessibility work on Lumen Atlas's map viewer for two years. We went from a failed audit to WCAG 2.2 AA: keyboard routes through every map control, a text alternative for each layer, and contrast that holds in both themes. Before each release I check the main journeys with VoiceOver and NVDA. I also wrote the team's guide to accessible charts, which three other teams now use.",
    language: "en",
    changedAt: at(11, 25, 14, 50),
  },
  {
    id: "take-home",
    question: "Are you willing to complete a take-home exercise?",
    answer: "Yes, if it takes four hours or less. I can return it within a week.",
    language: "en",
    changedAt: at(11, 24, 10, 30),
  },
  {
    id: "contract",
    question: "Are you open to contract roles?",
    answer: "No. I am looking for a permanent role.",
    language: "en",
    changedAt: at(11, 20, 17, 0),
  },
  {
    id: "adjustments",
    question: "Do you need any adjustments for the interview?",
    answer: "No, thank you.",
    language: "en",
    changedAt: at(11, 18, 9, 15),
  },
];
