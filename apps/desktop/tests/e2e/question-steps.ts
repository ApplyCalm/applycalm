// The fill turns of the question cards' end-to-end tests (Questions 15): one that asks what the
// profile does not answer, and one that types the person's answer, which it reads in its task.
import { handoff, read, type, upload } from "./fill-steps.ts";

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
/** The fill turn after the answer: it types the answer its task holds, and hands over. */
export const ANSWERED_TURN = {
  calls: [
    read,
    type("Why do you want to work at Orchard Lane? *", { answerOf: WHY }),
    handoff("ready_to_submit", READY),
  ],
};
