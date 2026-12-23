// A person points at the controls of a form that show what they hold, in a hidden tab. None is named
// by its answer, and a field that went from the page is not picked.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { Schema } from "effect";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT, watchFront } from "./app.ts";
import { pointNamesInHost } from "./tab-host-run.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());

const readResult = Schema.decodeUnknownSync(
  Schema.Struct({
    names: Schema.Unknown,
    mixed: Schema.Unknown,
    keys: Schema.Unknown,
    each: Schema.Number,
  }),
);

/** The commands one more list takes, as each control is found once and let go. */
const EACH = 16;

void test("no field is named by what it holds", LIMIT, async () => {
  const address = forms.pageUrl("point-names");
  const { names, mixed, keys, each } = readResult(
    await pointNamesInHost(freshFolder("point-names"), address),
  );
  assert.deepEqual(names, {
    // Its kind, its question, the group or the heading over it, and how many read the same.
    alone: ["button", "", null, 2],
    degree: ["button", "Degree", null, 1],
    place: ["button", "Location", null, 1],
    period: ["combobox", "Notice period", null, 1],
    chip: ["button", "Remove", null, 1],
    languages: ["combobox", "Languages", null, 1],
    nickname: ["textbox", "Your nickname", null, 1],
    street: ["textbox", "Street:", null, 1],
    note: ["textbox", "We will write to", null, 1],
    remove: ["button", "Delete", null, 1],
    file: ["button", "", null, 2],
    mail: ["link", "", null, 1],
    early: ["radio", "Shift", null, 1],
    late: ["radio", "Shift", null, 1],
    part: ["radio", "Contract", null, 1],
    current: ["textbox", "Company", "Current employer", 1],
    previous: ["textbox", "Company", "Previous employer", 1],
    send: ["button", "Submit application", null, 1],
    stretched: ["textbox", "Lower field", null, 1],
  });
  // Forms that mix a question with an answer in one name, one group or one block.
  assert.deepEqual(mixed, {
    code: ["combobox", "Phone", null, 1],
    phone: ["textbox", "Phone", null, 1],
    other: ["checkbox", "Other:", null, 1],
    otherText: ["textbox", "Other:", null, 1],
    news: ["checkbox", "Send updates to", null, 1],
    day: ["textbox", "Start date", null, 1],
    choose: ["button", "Choose date", null, 1],
    flag: ["button", "Change country", null, 1],
    work: ["radio", "May you work here?", "Eligibility", 1],
    visa: ["radio", "Do you need a visa?", "Eligibility", 1],
    title: ["textbox", "Job title", null, 1],
    drop: ["button", "Remove", null, 1],
    tags: ["textbox", "Skills", null, 1],
    country: ["combobox", "Country", null, 1],
    cv: ["button", "Resume/CV (.pdf, .docx)", null, 1],
    studied: ["button", "Studied", null, 1],
    notice: ["combobox", "Notice", null, 1],
    apply: ["button", "Apply", null, 1],
  });
  assert.deepEqual(keys, { gone: { kind: "over" }, drawn: ["button", "Location", null, 1] });
  assert.ok(each <= EACH, `one more list takes ${String(each)} commands`);
});

void test("the app never came to the front while the tests ran", neverInFront);
