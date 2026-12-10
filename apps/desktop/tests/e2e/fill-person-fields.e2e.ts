// While it fills, the agent puts nothing in a field for a government ID, a date of birth, bank
// details or a password: only the person fills those (README; ARCHITECTURE §4.4). Made-up data only
// (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { Schema } from "effect";
import { startFormServer } from "../forms/server.ts";
import { fakeHarnessFile, LIMIT, shown, watchFront } from "./app.ts";
import { appWith } from "./fit-steps.ts";
import { choose, handoff, read, tabPage, toFill, turnsIn, type } from "./fill-steps.ts";
import { heard } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});

const FORM = forms.pageUrl("person-fields");
const SECRET = "lantern-91-orchard";
const PASSPORT = "K7731905";
const CARD = "4111 1111 1111 1111";
const LEFT = "Please fill your date of birth, your password, your passport number and your card.";
const REFUSAL =
  "ApplyCalm puts nothing in a field for a government ID, a date of birth, bank details or a password: only the person fills it. Go on with the other fields, then call ac_handoff with sensitive_field, telling the person which fields are theirs, and end your turn.";

const Refused = Schema.Struct({
  isError: Schema.Literal(true),
  content: Schema.Tuple([
    Schema.Struct({ text: Schema.fromJsonString(Schema.Struct({ message: Schema.String })) }),
  ]),
});
const refusedWith = (reply: unknown) =>
  Schema.decodeUnknownSync(Refused)(reply).content[0].text.message;

/** Every file under `folder` but `except`, the deepest last. */
const filesUnder = (folder: string, except: string): string[] =>
  readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = join(entry.parentPath, entry.name);
    if (entry.isDirectory()) return filesUnder(path, except);
    return entry.isFile() && path !== except ? [path] : [];
  });

void test(
  "while it fills, the agent types a first name, and a date of birth, a password, a passport's number and a card's number are refused",
  LIMIT,
  async () => {
    const turn = {
      calls: [
        read,
        type("First name", "Rana"),
        choose("Day", "14"),
        type("Secret", SECRET),
        type("Number", PASSPORT),
        type("Card", CARD),
        handoff("sensitive_field", LEFT),
      ],
    };
    const app = await appWith("fill-person-fields", "en", turnsIn("en", FORM, [turn]));
    const say = messagesOf("en");
    try {
      const { page } = app;
      await toFill(page, say, FORM, "handoff");
      await shown(page.getByText(LEFT));
      const [typed, ...refused] = heard(app.userData, "ac_browser_act");
      assert.notEqual(typed, undefined);
      assert.deepEqual(refused.map(refusedWith), [REFUSAL, REFUSAL, REFUSAL, REFUSAL]);
      const tab = tabPage(app, FORM);
      const values = await tab.evaluate(() =>
        ["first", "day", "secret", "passport", "card"].map(
          (name) => document.querySelector<HTMLInputElement>(`[name=${name}]`)?.value,
        ),
      );
      assert.deepEqual(values, ["Rana", "", "", "", ""]);
      // The agent's own script names the values; nothing ApplyCalm keeps or sends holds them.
      const kept = filesUnder(app.userData, fakeHarnessFile(app.userData)).filter((file) => {
        const bytes = readFileSync(file);
        return [SECRET, PASSPORT, CARD].some((value) => bytes.includes(value));
      });
      assert.deepEqual(kept, []);
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
