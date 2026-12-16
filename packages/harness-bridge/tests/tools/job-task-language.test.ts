// The language the agent writes to the person in: the app's, which the person chose in Settings,
// while what goes to the employer keeps its own (PROGRESS, Questions 78 and 88; ARCHITECTURE §12.1).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Schema } from "effect";
import {
  emailTurn,
  fillTurn,
  fitTurn,
  jobTurn,
  lookAgainTurn,
  packTurn,
  searchTurn,
  tailorTurn,
  type ToldAfterSite,
} from "../../src/tools/job-task.ts";
import { call, withRun } from "./fill-run.ts";

// Made-up data only (AGENTS.md, rule 8).
const LINK = "https://kestrelmaps.example/careers/frontend";
const FORM = "https://boards.greenhouse.example/kestrelmaps/jobs/4021";
const JOB = { company: "Kestrel Maps", role: "Frontend Engineer, Maps", description: "Maps." };
const CV = {
  language: "en",
  title: "Frontend Engineer",
  summary: "I build maps for the web.",
  skills: ["TypeScript"],
  entries: [],
};
const ANSWERS = [{ question: "When can you start?", answer: "In May." }];

/** Every job turn, for a person who wrote nothing, in an app set to `appLanguage`. */
async function turnsIn(appLanguage: "en" | "ar") {
  const told = { messages: [], newMessages: [], appLanguage, pictures: [] };
  const made = { job: JOB, cv: "resume.pdf", kept: null, ...told };
  return [
    jobTurn(LINK, told),
    lookAgainTurn(LINK, FORM, told),
    fitTurn(JOB, told),
    tailorTurn(JOB, CV, [], told),
    fillTurn({ job: JOB, form: FORM, cv: "resume.pdf", answers: ANSWERS, ...told }),
    await packTurn({ ...made, savedAnswers: ANSWERS }),
    emailTurn(made),
  ];
}

const readLanguage = Schema.decodeUnknownSync(
  Schema.fromJsonString(Schema.Struct({ appLanguage: Schema.optionalKey(Schema.String) })),
);
const languageOf = (task: string) => readLanguage(task.slice(task.lastIndexOf("\n") + 1));

void test("every job turn hands the agent the app's language as data", async () => {
  const languages: ToldAfterSite["appLanguage"][] = ["en", "ar"];
  for (const appLanguage of languages) {
    for (const { task } of await turnsIn(appLanguage)) {
      assert.deepEqual(languageOf(task), { appLanguage });
    }
  }
});

void test("every job prompt names the app's language as the person's, and a reply keeps its message's", async () => {
  for (const { prompt } of await turnsIn("ar")) {
    assert.match(
      prompt,
      /The person's language is the app's language, under appLanguage in the data: en for English, ar for Arabic\./,
    );
    assert.match(prompt, /Write in it all the person reads from you, such as notes, reasons/);
    assert.match(prompt, /A reply to a message is in that message's language\./);
    assert.match(
      prompt,
      /Words for the employer, in a form, a CV, an email or a pack's answers, keep the language your steps give them, or the job posting's language where they give none\./,
    );
  }
});

// The council of app-language: a question card shows the form's question, and its answer goes into
// the form as it is, so neither takes the app's language, and a saved answer matches the form's words.
void test("a question about a form's field keeps the form's words and its draft the form's language", async () => {
  for (const { prompt } of await turnsIn("ar")) {
    assert.match(
      prompt,
      /A question you ask about a form's field keeps the form's own words, and its draft the form's language, as the answer goes into the form as it is\./,
    );
    assert.doesNotMatch(prompt, /the one exception/);
  }
});

void test("the fill brief gives ac_ask_user priority when it refuses the form's exact words", () =>
  withRun("question-language", async ({ server, asked }) => {
    const refused = await call(server, "ac_ask_user", { question: "Have you worked at a bank?" });
    assert.equal(refused?.isError, true);
    assert.match(refused?.content[0]?.text ?? "", /again in other words/);
    const draft = await call(server, "ac_ask_user", {
      question: "Where did you work?",
      draft: "Cedar Bank",
    });
    assert.equal(draft?.isError, true);
    assert.match(draft?.content[0]?.text ?? "", /or with no draft/);
    assert.equal(asked(), 0);

    const { prompt } = fillTurn({
      job: JOB,
      form: FORM,
      cv: "resume.pdf",
      answers: [],
      messages: [],
      newMessages: [],
      pictures: [],
      appLanguage: "ar",
    });
    assert.match(prompt, /The rules of ac_ask_user take priority over quoting the form exactly\./);
    assert.match(
      prompt,
      /If it asks you to rephrase a question, keep its meaning and the form's language\./,
    );
    assert.match(
      prompt,
      /If it refuses only the draft, keep the question and revise or omit the draft\./,
    );
    assert.match(prompt, /Never rephrase a request for a field only the person fills\./);
  }));

void test("the words for the employer keep the language each turn's steps give them", async () => {
  const [, , , tailor, fill] = await turnsIn("ar");
  assert.match(tailor?.prompt ?? "", /Write in the CV's language\./);
  assert.match(fill?.prompt ?? "", /in the form's language\./);
});

void test("an English interface keeps an Arabic posting and form alongside the chosen English CV", () => {
  const job = { company: "خرائط الصقر", role: "مهندس واجهات", description: "تطوير خرائط تفاعلية." };
  const answers = [{ question: "متى يمكنك البدء؟", answer: "في مايو." }];
  const appLanguage = "en";
  const told: ToldAfterSite = { messages: [], newMessages: [], pictures: [], appLanguage };
  const tailor = tailorTurn(job, CV, [], told);
  const fill = fillTurn({ job, form: FORM, cv: "resume.pdf", answers, ...told });
  const read = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Unknown));
  const data = (task: string) => read(task.slice(task.lastIndexOf("\n") + 1));
  const shared = { job, messages: [], newMessages: [], appLanguage };
  assert.deepEqual(data(tailor.task), { ...shared, cv: CV, entries: [] });
  assert.deepEqual(data(fill.task), { ...shared, form: FORM, cv: "resume.pdf", answers });
  assert.match(tailor.prompt, /Write in the CV's language\./);
  assert.match(fill.prompt, /the form's own words, and its draft the form's language/);
});

// The council of app-language: the job's text is what the CV fit and the tailoring read, so the
// agent keeps it as the posting gives it, not in the app's language.
void test("the first turn keeps the job's text in the posting's own words", async () => {
  const [job, again] = await turnsIn("ar");
  for (const turn of [job, again]) {
    assert.match(
      turn?.prompt ?? "",
      /Keep the job with ac_job_record: the company, the role and the posting's text, in the posting's own words and language./,
    );
  }
});

// The council of app-language: a long turn's summary may leave out the data, so it keeps the
// language the agent writes to the person in.
void test("every job turn's summary keeps the app's language", async () => {
  for (const { compactPrompt } of await turnsIn("ar")) {
    assert.match(
      compactPrompt,
      /Copy appLanguage from the data as it is, whatever language the summary is in.$/,
    );
  }
  assert.doesNotMatch(searchTurn("Kestrel Maps").compactPrompt, /appLanguage/);
});

void test("the search turn writes the person nothing, so it is told no language", () => {
  const { prompt, task } = searchTurn("Kestrel Maps, frontend engineer");
  assert.deepEqual(languageOf(task), {});
  assert.doesNotMatch(prompt, /appLanguage|person's language/);
});
