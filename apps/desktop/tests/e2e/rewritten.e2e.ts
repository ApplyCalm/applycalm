// Boxes that change what the agent types, as a mask for money does, on a real Chromium tab: the act
// says that the box shows another text, and never which one (ARCHITECTURE §4.4).
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT } from "./app.ts";
import { actsInHost, typedSendsInHost } from "./tab-host-run.ts";

const forms = await startFormServer();
after(() => forms.close());

const type = (name: string, text: string) => ({
  kind: "type" as const,
  role: "textbox",
  name,
  text,
});
const ACTED = { acted: true };
const REWRITTEN = { acted: true, rewritten: true };

void test("an act tells when its box shows another text than the one typed", LIMIT, async () => {
  const page = forms.pageUrl("rewritten");
  const { answers, kept } = await actsInHost(freshFolder("rewritten"), page, [
    type("Full name", " Rana Haddad "),
    type("Expected salary", "4000"),
    type("Expected salary", "4000,00"),
    type("Short note", "I can start in March"),
    type("Cover letter", "Dear team,\r\nI drive."),
    type("Street", "12 Garden Row"),
    type("Staff code", "A12"),
    type("Town", "Dublin"),
    type("Comments", "Thank you."),
    type("Nickname", "Rana"),
    type("Job title", "Driver"),
  ]);
  assert.deepEqual(answers, [
    ACTED,
    REWRITTEN,
    // The right amount this time, which only a read tells: the page still wrote it its own way.
    REWRITTEN,
    REWRITTEN,
    ACTED,
    REWRITTEN,
    REWRITTEN,
    // This page writes the town its own way once the box is left, after the act has answered.
    ACTED,
    // A box that is no field of a form is not read back.
    ACTED,
    // The page fails as the first is read and answers too late for the second, so neither is known.
    REWRITTEN,
    REWRITTEN,
  ]);
  assert.deepEqual(kept, {
    // The page took the outer spaces away, which makes no other text.
    name: "Rana Haddad",
    salary: "R$\u00A04.000,00",
    short: "I can",
    letter: "Dear team,\nI drive.",
    street: "",
    code: "",
    town: "DUBLIN",
    remarks: "Thank you.",
    nickname: "Rana",
    title: "Driver",
  });
});

// The form is the person's then, and only this answer can tell that the box needs their look too.
void test(
  "an act tells of the other text also when the page tries to send its form",
  LIMIT,
  async () => {
    const { answers } = await actsInHost(
      freshFolder("rewritten-sends"),
      forms.pageUrl("rewritten"),
      [type("Hourly rate", "40")],
    );
    assert.deepEqual(answers, [
      { handoff: "button_needs_human", pagePosted: true, rewritten: true },
    ]);
  },
);

// Chromium answers nothing of a page whose form waits for Send it, so the box is read another way.
void test(
  "a tab that holds the form tells of a box only where its page changed the text",
  LIMIT,
  async () => {
    const page = forms.pageUrl("rewritten");
    const saw = await typedSendsInHost(freshFolder("rewritten-held"), page, "typed-loads");
    const answer = { handoff: "button_needs_human", pagePosted: true };
    const same = { answer, held: 1 };
    const other = { answer: { ...answer, rewritten: true }, held: 1 };
    assert.deepEqual(saw, { same, other, moved: other, sameFramed: same, otherFramed: other });
  },
);
