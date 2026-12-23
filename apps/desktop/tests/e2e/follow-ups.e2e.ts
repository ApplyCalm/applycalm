// Follow-up reminders in the real app (ROADMAP, Phase 5): one notification tells of what came due
// while the app was closed, and one as a reminder comes due. A hidden run writes each to a file, so
// none shows on the owner's screen.
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import {
  assertNoErrorsLogged,
  freshFolder,
  LIMIT,
  shownWhen,
  startApp,
  watchFront,
} from "./app.ts";
import { ANALYST, inDays, keepSent, PLANNER, remind, SENT } from "./follow-ups-steps.ts";
import { messagesOf } from "./messages.ts";
import { told, untilTold } from "./notice-steps.ts";
import { WAKES } from "./wake-words.ts";

const neverInFront = watchFront();

for (const language of ["en", "ar"] as const) {
  const say = messagesOf(language);
  const title = say("notice.followUp");
  const several = { title, body: say("notice.followUpsMany", { number: "2" }), sound: false };
  const one = { title, body: say("notice.followUpOne"), sound: false };
  const settings = { language, appearance: "light" } as const;

  void test(
    `in ${language}, one summary tells of the reminders that came due while the app was closed`,
    LIMIT,
    async () => {
      const userData = freshFolder(`follow-ups-${language}`);
      const [, , later = ""] = await keepSent(userData, [
        [SENT, inDays(-1)],
        [PLANNER, inDays(-3)],
        [ANALYST, inDays(20)],
      ]);
      const app = await startApp(userData, settings);
      try {
        await untilTold(userData, 1);
        assert.deepEqual(told(userData), [several]);
        writeFileSync(join(userData, "notice-press"), "several");
        await shownWhen(app.page, () => location.hash === "#applications", {});
      } finally {
        await app.close();
      }
      const main = join(import.meta.dirname, "wake-main.ts");
      const again = await startApp(userData, settings, { main });
      try {
        // The day comes while the computer sleeps, so only the wake can tell of it.
        await remind(userData, later, inDays(-1));
        await again.page.evaluate((words) => console.info(words), WAKES);
        await untilTold(userData, 2);
        assert.deepEqual(told(userData), [several, one]);
        writeFileSync(join(userData, "notice-press"), later);
        await shownWhen(again.page, ({ hash }) => location.hash === hash, {
          hash: `#applications/${later}`,
        });
      } finally {
        await again.close();
      }
      assertNoErrorsLogged(userData);
    },
  );
}

void test("the app never came to the front while the tests ran", neverInFront);
