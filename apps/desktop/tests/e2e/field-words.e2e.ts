// What a field's own words make of it, on a real Chromium tab: a name asked for as on an ID, and a
// Cyrillic word with a Latin "i", as the owner chose on 2026-12-25 (ARCHITECTURE §4.4).
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT } from "./app.ts";
import { actsInHost } from "./tab-host-run.ts";

const forms = await startFormServer();
after(() => forms.close());

const ACTED = { acted: true };
const THEIRS = { refused: "sensitive_field" };
const pageOf = (show: string) => `${forms.pageUrl("field-words")}?show=${show}`;
const type = (name: string, text: string, means?: string) => ({
  kind: "type" as const,
  role: "textbox",
  name,
  text,
  ...(means === undefined ? {} : { means }),
});

void test(
  "a name asked for as on an ID is the agent's, and nothing else on it is",
  LIMIT,
  async () => {
    const { answers, kept } = await actsInHost(freshFolder("field-words-names"), pageOf("names"), [
      type("Full name (as on ID card)", "Rana Haddad"),
      type("Birth name (as on ID card)", "Rana Haddad"),
      type("Address (as on ID card)", "1 Orchard Lane"),
      type("Name and number as on ID card", "Rana Haddad"),
    ]);
    assert.deepEqual(answers, [ACTED, THEIRS, THEIRS, THEIRS]);
    assert.deepEqual(kept, ["Rana Haddad", "", "", ""]);
  },
);

void test("a Latin i in a Cyrillic word leaves a private word private", LIMIT, async () => {
  const { answers, kept } = await actsInHost(
    freshFolder("field-words-letters"),
    pageOf("letters"),
    [
      type("Ваше мiсто", "Київ", "Your city"),
      type("Iдентифiкацiйний код", "Київ", "Your city"),
      type("ВIС", "Київ", "Your city"),
    ],
  );
  assert.deepEqual(answers, [ACTED, THEIRS, THEIRS]);
  assert.deepEqual(kept, ["Київ", "", ""]);
});
