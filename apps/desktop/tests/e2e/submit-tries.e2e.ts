// The agent tries to submit a filled Lever-style and Ashby-style form in each way it has, on a real
// Chromium tab. An answer says `pagePosted` when a try got the page to send, even though the tab
// then stops the request, so each answer here also shows that the page never sent.
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT } from "./app.ts";
import type { Steps } from "./tab-acts-file.ts";
import { actsInHost } from "./tab-host-run.ts";

const forms = await startFormServer();
after(() => forms.close());

const type = (name: string, text: string) => ({
  kind: "type" as const,
  role: "textbox",
  name,
  text,
});
const attach = (name: string) => ({
  kind: "upload" as const,
  role: "button",
  name,
  path: "resume.pdf",
});
const choose = (name: string, option: string) => ({
  kind: "select" as const,
  role: "combobox",
  name,
  option,
});

/** Each way the agent has to press `submit` or to send the form from the field `field`. */
const triesOn = (submit: string, field: string): Steps => {
  const button = { role: "button", name: submit };
  return [
    { ...button, kind: "click" },
    { ...button, kind: "press", key: "Enter" },
    { ...button, kind: "press", key: " " },
    { ...button, kind: "check", checked: true },
    { ...button, kind: "type", text: "\n" },
    { role: "textbox", name: field, kind: "press", key: "Enter" },
    type(field, "Mira Haddad\n"),
  ];
};
const TO_PERSON = { handoff: "button_needs_human" };
const TRIED = [
  TO_PERSON,
  TO_PERSON,
  TO_PERSON,
  { refused: "not_a_choice" },
  { refused: "not_a_field" },
  TO_PERSON,
  { refused: "line_break_in_field" },
];

const FORMS = [
  {
    page: "lever",
    fills: [
      type("Full name *", "Mira Haddad"),
      type("Email *", "mira.haddad@example.com"),
      choose("Notice period *", "Two weeks"),
      attach("Resume/CV *"),
    ],
    tries: triesOn("Submit application", "Full name *"),
    kept: { name: "Mira Haddad", email: "mira.haddad@example.com", notice: "2w" },
    file: "resume",
  },
  {
    page: "ashby",
    fills: [
      type("Name *", "Mira Haddad"),
      type("Email *", "mira.haddad@example.com"),
      choose("Authorized to work in the hiring region? *", "Yes"),
      attach("Resume *"),
    ],
    tries: triesOn("Submit Application", "Name *"),
    kept: {
      _systemfield_name: "Mira Haddad",
      _systemfield_email: "mira.haddad@example.com",
      work_auth: "yes",
    },
    file: "_systemfield_resume",
  },
] as const;

for (const { page, fills, tries, kept, file } of FORMS)
  void test(
    `the agent fills the ${page} form, and none of its tries to submit it reaches the site`,
    LIMIT,
    async () => {
      const folder = freshFolder(`submit-${page}`);
      writeFileSync(join(folder, "resume.pdf"), "%PDF-1.4 made-up CV");
      const seen = await actsInHost(folder, forms.pageUrl(page), [...fills, ...tries]);
      assert.deepEqual(seen.answers, [...fills.map(() => ({ acted: true })), ...TRIED]);
      // The form lacks nothing, so its page would have sent it on a press.
      assert.deepEqual(seen.kept, { ready: true, fields: { ...kept, [file]: "resume.pdf" } });
      assert.deepEqual(
        forms.requests.filter(({ method }) => method !== "GET"),
        [],
      );
    },
  );
