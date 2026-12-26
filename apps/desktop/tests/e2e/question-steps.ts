// The fill turns of the question cards' end-to-end tests (Questions 15): one that asks what the
// profile does not answer, and one that types the person's answer, which it reads in its task.
import type { Page } from "playwright-core";
import { handoff, read, type, upload } from "./fill-steps.ts";
import type { Say } from "./messages.ts";

// Made-up data only (AGENTS.md, rule 8).
export const WHY = "Why do you want to work at Orchard Lane?";
export const DRAFT = "I have answered support questions about planning software for three years.";
export const ANSWER =
  "Community gardens run on volunteers, and I like helping them get the tools right.";
const READY = "I filled the form with your answer and attached your CV. Read it, then submit.";

/** The fill turn that fills what the profile answers, finds no saved answer, and asks. */
export const ASK_TURN = {
  calls: [
    read,
    { name: "ac_profile_get", arguments: {} },
    type("First name *", "Rana"),
    type("Last name *", "Example"),
    type("Email *", "rana@example.com"),
    upload("Resume/CV *", "resume.pdf"),
    { name: "ac_qa_lookup", arguments: { question: WHY } },
    { name: "ac_ask_user", arguments: { question: WHY, draft: DRAFT } },
  ],
};
/**
 * A question whether the person holds a thing whose words name no field only they fill, which
 * takes Yes or No alone; one that names a bank account is refused (Question 83).
 */
export const HELD = "Do you have a valid UK passport?";
/** The fill turn that asks the held question, with a draft the card does not show. */
export const HELD_TURN = {
  calls: [
    read,
    { name: "ac_profile_get", arguments: {} },
    type("First name *", "Rana"),
    upload("Resume/CV *", "resume.pdf"),
    { name: "ac_qa_lookup", arguments: { question: HELD } },
    { name: "ac_ask_user", arguments: { question: HELD, draft: "Yes, issued in 2030" } },
  ],
};
/** The fill turn after the held answer, which hands over. */
export const AFTER_HELD_TURN = { calls: [read, handoff("ready_to_submit", READY)] };
export const WIDE_QUESTION = "OrchardLane" + "CommunityGarden".repeat(8) + "Planting?";
export const ASK_WIDE = {
  calls: [
    ...ASK_TURN.calls.slice(0, -2),
    { name: "ac_ask_user", arguments: { question: WIDE_QUESTION } },
  ],
};

/** The fill turn after the answer: it types the answer its task holds, and hands over. */
export const ANSWERED_TURN = {
  calls: [
    read,
    type("Why do you want to work at Orchard Lane? *", { answerOf: WHY }),
    handoff("ready_to_submit", READY),
  ],
};

/** The header's way to the first question that waits. */
export const wayToQuestion = (page: Page, say: Say) =>
  page.locator("header").getByRole("button", { name: say("workspace.goToQuestion") });

export function fieldInView(field: Element) {
  const view = field.closest("[data-part=feed]")?.getBoundingClientRect();
  const rect = field.getBoundingClientRect();
  return view && rect.top < view.bottom && rect.bottom > view.top;
}

export function firstLineOf(words: Element) {
  const text = words.firstChild;
  if (!(text instanceof Text)) throw new Error("Question text missing");
  const range = new Range();
  range.setStart(text, 0);
  for (let end = 1; end <= text.length; end += 1) {
    range.setEnd(text, end);
    if (range.getClientRects().length > 1) return text.data.slice(0, end - 1);
  }
  throw new Error("Question fits on one line");
}

export const TWO_QUESTIONS = {
  calls: [
    ...ASK_TURN.calls,
    { name: "ac_ask_user", arguments: { question: "When could you start?" } },
  ],
};

export function longQuestion(language: "en" | "ar") {
  const [question, match]: [string, string] =
    language === "en"
      ? [
          "How would you help a new volunteer plan their first week at the community garden and choose the tools they need for planting?",
          "planting",
        ]
      : [
          "كيف تساعد متطوعًا جديدًا في التخطيط لأسبوعه الأول في الحديقة واختيار الأدوات التي يحتاج إليها لزراعة الخضروات؟",
          "الخضروات",
        ];
  const ask = {
    calls: [
      ...ASK_TURN.calls.slice(0, -2),
      { name: "ac_qa_lookup", arguments: { question } },
      { name: "ac_ask_user", arguments: { question, draft: DRAFT } },
    ],
  };
  return { question, match, ask };
}
