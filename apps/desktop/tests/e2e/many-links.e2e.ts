// A list of job links pasted at once: the box says how many it found, the first starts and the
// others wait in the line in their order (ARCHITECTURE §5, step 1).
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts many-links
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { count } from "../../src/renderer/format.ts";
import { LINKS_MAX } from "../../src/shared/sent-job.ts";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, setPageSize, shown, STEP_MS, watchFront } from "./app.ts";
import { appWith, attachmentShot } from "./fit-steps.ts";
import { firstTurnCalls, JOB, send } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";
import { until } from "./until.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());
const shots = join(import.meta.dirname, "../../dist/e2e/many-links");
mkdirSync(shots, { recursive: true });

// Made-up data only (AGENTS.md, rule 8).
const linkOf = (name: string) => `${forms.pageUrl("employer")}?${name}`;
const shortOf = (name: string) => linkOf(name).replace("http://", "");
/** A list as a person pastes it, with a heading, a mark before each link and one link twice. */
const PASTED = [
  "Jobs I like",
  ...["orchard", "birch", "cedar", "birch"].map((name) => `- ${linkOf(name)}`),
].join("\n");
/** A first turn that has read its job and works until the app closes. */
const AT_WORK = {
  calls: firstTurnCalls(`${forms.pageUrl("greenhouse")}?other`).slice(0, 3),
  waits: true,
};

const found = (page: Page) => page.locator("[data-part=links-found]");
const looks = [
  ["en", "light", "other"],
  ["ar", "dark", "few"],
] as const;

for (const [language, appearance, three] of looks)
  void test(`three links pasted at once are three applications in ${language}`, LIMIT, async () => {
    const app = await appWith(`many-links-${language}`, language, [AT_WORK], appearance);
    const { page } = app;
    const say = messagesOf(language);
    try {
      await setPageSize(page, { width: 1280, height: 800 });
      const box = page.getByRole("textbox", { name: say("composer.label") });
      await box.fill(linkOf("orchard"));
      assert.equal(await found(page).innerText(), "");
      await box.fill(PASTED);
      const says = [
        say(`start.linksFound_${three}`, { n: "3" }),
        say("start.linksTwice_one", { n: "1" }),
        say("start.linesLeftOut_one", { n: "1" }),
      ];
      assert.equal(await found(page).innerText(), says.join(" "));
      await shown(found(page));
      await attachmentShot(page, join(shots, `found-${language}-${appearance}.png`));
      // One more than start at once: Send stays off, so Enter keeps the list too.
      const over = Array.from({ length: LINKS_MAX + 1 }, (_, job) => linkOf(String(job)));
      await box.fill(over.join("\n"));
      const most = { n: count(over.length, language), most: count(LINKS_MAX, language) };
      assert.equal(await found(page).innerText(), say("start.linksTooMany", most));
      const button = page.getByRole("button", { name: say("composer.send"), exact: true });
      assert.equal(await button.isDisabled(), true);
      await box.press("Enter");
      assert.equal(await box.inputValue(), over.join("\n"));
      await send(page, say, PASTED);
      await shown(page.getByRole("heading", { name: JOB.role }), { timeout: STEP_MS });
      const line = page.locator("[data-part=waiting-line]");
      await until("the other two in the line", async () => {
        const rows = await line.locator("li a [data-role]").allInnerTexts();
        return rows.join() === [shortOf("birch"), shortOf("cedar")].join() || undefined;
      });
      await shown(line);
      await attachmentShot(page, join(shots, `line-${language}-${appearance}.png`));
    } finally {
      await app.close();
    }
  });

void test("the app never came to the front while the tests ran", neverInFront);
