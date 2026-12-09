// Settings' Providers says how long ago it checked, and the words move on with the clock. A minute
// of the app's own time passes, since the one stand-in for the clock is Effect's test clock.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts checked-time
import { test } from "node:test";
import { freshFolder, LIMIT, shown, startApp, watchFront } from "./app.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();

/** Past the minute after the check, with room for a slow machine. */
const PAST_A_MINUTE = 90_000;

void test("live Providers reads Checked 1m ago a minute after the check", LIMIT, async () => {
  const say = messagesOf("en");
  const app = await startApp(freshFolder("checked-time"), { language: "en", appearance: "light" });
  try {
    await app.page.goto("applycalm://app/index.html#settings");
    await shown(app.page.getByText(say("settings.providers.checkedNow"), { exact: true }));
    const minute = say("settings.providers.checkedAgo", { time: "1m" });
    await shown(app.page.getByText(minute, { exact: true }), { timeout: PAST_A_MINUTE });
  } finally {
    await app.close();
  }
});

void test("the app never came to the front while the tests ran", neverInFront);
