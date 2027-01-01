// The permission card on what Claude Code asks with the person's own setup (ARCHITECTURE §3.3): each
// request in its shapes, answered by a press. Claude Code is scripted, on a made-up form. Pictures
// go to dist/e2e/approvals.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts approvals-claude
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { Schema } from "effect";
import type { Page } from "playwright-core";
import { assertNoErrorsLogged, LIMIT, shown, watchFront } from "./app.ts";
import { CLAUDES, TONE } from "./approval-asks.ts";
import {
  askedApp,
  asking,
  cardOf,
  closeForms,
  keptAnswers,
  type Look,
  on,
  press,
  type Shot,
  shotsOf,
} from "./approval-steps.ts";
import { fitCard } from "./fit-steps.ts";
import { heard } from "./job-steps.ts";
import type { Say } from "./messages.ts";

const neverInFront = watchFront();
after(closeForms);

const LOOKS: readonly Look[] = [
  { language: "en", appearance: "light" },
  { language: "ar", appearance: "dark" },
];

/** What Claude Code heard of each request, by the id of the call it was for. */
const readTold = Schema.decodeUnknownSync(
  Schema.Array(
    Schema.Struct({
      toolUseID: Schema.String,
      behavior: Schema.String,
      updatedInput: Schema.optionalKey(
        Schema.Struct({
          answers: Schema.optionalKey(Schema.Record(Schema.String, Schema.String)),
        }),
      ),
    }),
  ),
);

/** Presses through what Claude Code asks: a yes to all but the site. */
async function answerClaude(page: Page, say: Say, shot: Shot) {
  const command = await asking(page, say("approval.command"));
  await shown(command.getByText("python3 tidy.py --keep letters", { exact: true }));
  await on(command, say("approval.allow"));
  await shot("claude-command");
  await press(command, say("approval.allow"));
  const files = await asking(page, say("approval.files"));
  await shown(files.getByText("/Users/made-up/letters/index.md", { exact: true }));
  await press(files, say("approval.allow"));
  const site = await asking(page, say("approval.site"));
  await shown(site.getByText("https://books.example.com/list?page=2", { exact: true }));
  await on(site, say("approval.allow"));
  await shot("claude-site");
  await press(site, say("approval.refuse"));
  const server = await asking(page, say("approval.server"));
  await shown(server.getByText("made-up-notes", { exact: true }));
  await on(server, say("approval.allow"));
  await shot("claude-server");
  await press(server, say("approval.allow"));
  const skill = await asking(page, say("approval.builtIn", { name: "Claude Code" }));
  await shown(skill.getByText(say("approval.skillLasts"), { exact: true }));
  await on(skill, say("approval.allowWork"));
  await shot("claude-skill");
  await press(skill, say("approval.allowWork"));
  const questions = await asking(page, say("approval.questions"));
  await shown(questions.getByText(say("question.several"), { exact: true }));
  for (const name of [/Plain/, /Warm/]) await questions.getByRole("button", { name }).click();
  await on(questions, say("question.send"));
  await shot("claude-question");
  await questions.getByRole("button", { name: say("question.send") }).click();
}

for (const look of LOOKS) {
  void test(
    `in ${look.language}, what Claude Code asks shows on the same cards, and hears each answer`,
    LIMIT,
    async () => {
      const name = `approvals-claude-${look.language}`;
      const app = await askedApp(name, CLAUDES, { ...look, claude: true });
      const { page, say, userData } = app;
      try {
        await answerClaude(page, say, shotsOf(page, look));
        await fitCard(page, say);
        assert.equal(await cardOf(page).count(), 0);
        const told = readTold(heard(userData, "can_use_tool"));
        assert.deepEqual(
          told.map(({ toolUseID, behavior }) => [toolUseID, behavior]),
          [
            ["use-Bash", "allow"],
            ["use-Write", "allow"],
            ["use-WebFetch", "deny"],
            ["use-mcp__made-up-notes__delete_note", "allow"],
            ["use-Skill", "allow"],
            ["use-AskUserQuestion", "allow"],
          ],
        );
        assert.deepEqual(told.at(-1)?.updatedInput?.answers, { [TONE]: "Warm, Plain" });
        assert.deepEqual(await keptAnswers(page), [
          "allowed",
          "allowed",
          "refused",
          "allowed",
          "allowed",
          "allowed",
        ]);
        assertNoErrorsLogged(userData);
      } finally {
        await app.close();
      }
    },
  );
}

void test("the app never came to the front while the tests ran", () => {
  neverInFront();
});
