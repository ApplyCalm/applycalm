// The playbooks an organisation reviewed, in the real app (ARCHITECTURE §4.4): the agent that fills
// gets the one whose text was reviewed, and none for a system whose playbook changed since or was
// never listed. It fills the form all the same. Made-up data only (AGENTS.md, rule 8).
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts managed-guides
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { Schema } from "effect";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT, startApp, watchFront } from "./app.ts";
import { handoff, read, tabPage, toFill, turnsIn, type, untilEnded } from "./fill-steps.ts";
import { scriptTurns } from "./find-jobs-steps.ts";
import { heard } from "./job-steps.ts";
import { reviewed } from "./managed-steps.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());
const FORM = forms.pageUrl("greenhouse");

// Each address only names its system: no test reaches it.
const ASKED = {
  greenhouse: "https://boards.greenhouse.io/orchardlane/jobs/4012",
  lever: "https://jobs.lever.co/orchardlane/4012/apply",
  ashby: "https://jobs.ashbyhq.com/orchardlane/4012/application",
};
const FILL = {
  calls: [
    read,
    ...Object.values(ASKED).map((url) => ({ name: "ac_playbook_get", arguments: { url } })),
    type("First name *", "Rana"),
    handoff("ready_to_submit", "I filled your first name. Read the form, then submit."),
  ],
};
const Reply = Schema.Struct({
  isError: Schema.Literal(false),
  structuredContent: Schema.Struct({
    playbook: Schema.NullOr(Schema.Struct({ id: Schema.String })),
  }),
});
const idIn = (reply: unknown) =>
  Schema.decodeUnknownSync(Reply)(reply).structuredContent.playbook?.id ?? null;

void test(
  "the agent reads the playbook an organisation reviewed, and none that changed or was not listed",
  LIMIT,
  async () => {
    const userData = freshFolder("managed-guides");
    scriptTurns(userData, turnsIn("en", FORM, [FILL]));
    const file = join(userData, "policy.json");
    const changed = { id: "lever", sha256: "0".repeat(64) };
    writeFileSync(
      file,
      JSON.stringify({
        schemaVersion: 1,
        organization: "Harbour University Career Service",
        limits: { playbooks: [reviewed("greenhouse"), changed] },
      }),
    );
    const app = await startApp(
      userData,
      { language: "en", appearance: "light" },
      { APPLYCALM_POLICY_FILE: file },
    );
    try {
      await toFill(app.page, messagesOf("en"), FORM);
      await untilEnded(app.page, "ended");
      assert.deepEqual(heard(userData, "ac_playbook_get").map(idIn), ["greenhouse", null, null]);
      assert.equal(await tabPage(app, FORM).locator("#first_name").inputValue(), "Rana");
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
