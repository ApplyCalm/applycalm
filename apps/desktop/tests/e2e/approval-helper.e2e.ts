// An application whose helper waits for the person's yes while its agent asks for permission, in a
// run with their own setup (ARCHITECTURE §3.3 and §3.7): what stops the agent is named first, and
// each answer leaves the other card waiting. The agents are scripted, and the providers' tools call
// no AI. Pictures in dist/e2e/approvals.
import assert from "node:assert/strict";
import { join } from "node:path";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { assertNoErrorsLogged, LIMIT, shown, STEP_MS, watchFront } from "./app.ts";
import { COMMAND } from "./approval-asks.ts";
import { asking, cardOf, closeForms, keptAnswers, PICTURES, press } from "./approval-steps.ts";
import { attachmentShot, IMPORT_TURN } from "./fit-steps.ts";
import { connected, rowOf, stands, toFitTurn } from "./helper-steps.ts";
import { firstTurnCalls, heard } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
  await closeForms();
});
const LINK = forms.pageUrl("employer");
const FORM = forms.pageUrl("greenhouse");

// Made-up data only (AGENTS.md, rule 8).
const TASK = "Compare the profile with the posting";
const TURNS = [
  IMPORT_TURN,
  { calls: firstTurnCalls(FORM) },
  {
    calls: [{ name: "ac_delegate", arguments: { task: TASK, harness: "claude", model: "opus" } }],
    asks: [{ ...COMMAND, afterCalls: true }],
    waits: true,
  },
  { calls: [], says: "The profile names no garden software." },
];
const LOOKS = [
  { language: "en", appearance: "light", first: "request" },
  { language: "ar", appearance: "dark", first: "helper" },
] as const;

for (const { language, appearance, first } of LOOKS)
  void test(
    `in ${language}, a request and a helper wait together, and the ${first} answered first leaves the other`,
    LIMIT,
    async () => {
      const say = messagesOf(language);
      const settings = { language, appearance, ownSetup: true };
      const app = await connected(`approval-helper-${language}`, settings, TURNS);
      const { page, userData } = app;
      try {
        await toFitTurn(page, say, LINK, FORM);
        const card = await asking(page, say("approval.command"));
        const row = rowOf(page, TASK);
        const next = page.locator("[data-part=sidebar-dock] [data-next]");
        const helperYes = row.getByRole("button", { name: say("feed.helper.allow"), exact: true });
        await shown(helperYes);
        await shown(next.getByText(say("waiting.short.approval"), { exact: true }));
        await attachmentShot(page, join(PICTURES, `helper-${language}-${appearance}.png`));
        if (first === "request") {
          await press(card, say("approval.allow"));
          await shown(next.getByText(say("waiting.short.helper"), { exact: true }), {
            timeout: STEP_MS,
          });
          assert.equal(await cardOf(page).count(), 0);
          await helperYes.click();
          await stands(row, say, "feed.helper.finished");
        } else {
          await helperYes.click();
          await stands(row, say, "feed.helper.finished");
          await shown(next.getByText(say("waiting.short.approval"), { exact: true }));
          assert.deepEqual(heard(userData, COMMAND.method), []);
          await press(card, say("approval.allow"));
        }
        await shown(next, { state: "detached", timeout: STEP_MS });
        assert.deepEqual(heard(userData, COMMAND.method), [{ decision: "accept" }]);
        assert.deepEqual(await keptAnswers(page), ["allowed"]);
        assertNoErrorsLogged(userData);
      } finally {
        await app.close();
      }
    },
  );

void test("the app never came to the front while the tests ran", neverInFront);
