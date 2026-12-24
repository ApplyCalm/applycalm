// A person points at a field of the form that is on show while the agent works on another
// application in a tab of its own (ARCHITECTURE §4.2). Neither one hears anything of the other, no
// press made while they point sends a form in either tab, and the field goes with its message once
// that waited in the line. On made-up forms. Pictures go to dist/e2e/point-apart.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts point-apart
import assert from "node:assert/strict";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { Schema } from "effect";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT, setPageSize, shown, STEP_MS, watchFront } from "./app.ts";
import { handoff, read, tabPage, toFill, turnsIn, type, untilEnded } from "./fill-steps.ts";
import { appWith, attachmentShot } from "./fit-steps.ts";
import { endings, firstTurnCalls, send, shownId, toldData } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { pointApartInHost } from "./tab-host-run.ts";
import { until } from "./until.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());
const FORM = forms.pageUrl("point-at");
const shots = join(import.meta.dirname, "../../dist/e2e/point-apart");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

const posted = () => forms.requests.filter(({ method }) => method === "POST");
const moved = (session: number) => [{ application: "1", session, kind: "ended", why: "moved" }];

void test(
  "pointing in one application leaves the agent's work in another alone",
  LIMIT,
  async () => {
    const result = await pointApartInHost(freshFolder("point-apart"), FORM);
    assert.deepEqual(result, {
      beside: {
        began: true,
        many: true,
        picked: "Submit application",
        ended: false,
        whole: true,
        answer: "no",
        sameReader: true,
        actsBy: true,
        heard: [],
        owners: [1, 2],
      },
      // Both pages sent their form by themselves, and each waits for the person instead.
      alone: [1, 2],
      ended: { switched: moved(1), hidden: false, back: true, opened: [], other: moved(3) },
      // The turn reads with the reader the person points with, and the other tab's reader closed.
      turn: { began: true, said: "over", actsBy: [true, false] },
    });
    assert.deepEqual(posted(), []);
  },
);

const CITY = "City you live in";
const NOTE = { en: "The city should say Berlin.", ar: "يجب أن تكون المدينة برلين." };
const Told = Schema.Struct({
  pointed: Schema.Array(
    Schema.Struct({
      words: Schema.String,
      fields: Schema.Array(
        Schema.Struct({
          question: Schema.String,
          kind: Schema.String,
          ref: Schema.optionalKey(Schema.String),
        }),
      ),
    }),
  ),
});
const readTold = Schema.decodeUnknownSync(Schema.fromJsonString(Told));

/** Opens the application `id` from the sidebar. */
const openFrom = (page: Page, say: Say, id: string) =>
  page
    .getByRole("navigation", { name: say("frame.workingOn") })
    .locator(`a[href$="workspace/${id}"]`)
    .click();

/** Waits until the last run of the open application is at work. */
const untilWorking = (page: Page, what: string) =>
  until(what, async () => (await endings(page)).at(-1) === "working" || undefined);

/** The count of told tasks once it is over `before`. A turn is at work a little before its task. */
const toldPast = (userData: string, before: number) =>
  until("the next task", () => {
    const told = toldData(userData).length;
    return told > before ? told : undefined;
  });

/** Picks the city in the form on show, with the row's own buttons, and gives its chip. */
async function picksCity(page: Page, say: Say) {
  await page.locator("[data-part=point]").click();
  const bar = page.locator("[data-part=point-bar]");
  await bar.getByRole("button", { name: say("point.next") }).click();
  const name = page.locator("[data-part=point-name]");
  await shown(name.getByText(CITY, { exact: true }), { timeout: STEP_MS });
  await bar.getByRole("button", { name: say("point.add") }).click();
  const chip = page.locator("[data-part=pointed-fields]").getByRole("listitem");
  await shown(chip.filter({ hasText: CITY }));
}

for (const [language, appearance] of [
  ["en", "light"],
  ["ar", "dark"],
] as const)
  void test(
    `in ${language}, a field picked while the agent works on another application waits in the line with its message`,
    LIMIT,
    async () => {
      const say = messagesOf(language);
      const over = join(freshFolder(`point-apart-over-${language}`), "over");
      const fill = [read, type(CITY, "Porto"), handoff("ready_to_submit", "Read the form.")];
      const turns = [
        ...turnsIn(language, FORM, [{ calls: fill }]),
        { calls: firstTurnCalls(FORM).slice(0, 3), endsWhen: over },
        { calls: [read, handoff("ready_to_submit", "I read your note.")] },
      ];
      const app = await appWith(`point-apart-${language}`, language, turns, appearance);
      const { page, userData } = app;
      try {
        await setPageSize(page, { width: 1280, height: 800 });
        await toFill(page, say, FORM, "handoff");
        await untilEnded(page, "ended");
        const [first, form] = [shownId(page), tabPage(app, FORM)];
        await page
          .getByRole("button", { name: say("start.newApplication"), exact: true })
          .first()
          .click();
        await shown(page.getByRole("heading", { name: say("start.newApplication"), exact: true }));
        const before = toldData(userData).length;
        await send(page, say, `${forms.pageUrl("employer")}?maps`);
        const second = await until("new application", () => shownId(page) || undefined);
        await untilWorking(page, "its turn at work");
        const tasks = await toldPast(userData, before);
        await openFrom(page, say, first);
        await until(
          "its form on show",
          async () =>
            (await page.evaluate((id) => window.applycalm.reviewForm(id), first)) || undefined,
        );
        await picksCity(page, say);
        await attachmentShot(page, join(shots, `${language}-${appearance}-picked.png`));
        await send(page, say, NOTE[language]);
        await page.getByRole("button", { name: say("browser.handBack") }).click();
        await shown(page.locator("[data-part=waits-in-line]"), { timeout: STEP_MS });
        await attachmentShot(page, join(shots, `${language}-${appearance}-waits.png`));
        // The other application's turn goes on, and heard nothing of the field.
        await openFrom(page, say, second);
        await untilWorking(page, "its turn still at work");
        assert.equal(toldData(userData).length, tasks);
        assert.doesNotMatch(toldData(userData).at(-1) ?? "", /pointed/u);
        assert.equal(await form.locator("#city").inputValue(), "Porto");
        writeFileSync(over, "");
        const told = await until("the task about the field", () =>
          toldData(userData).length > tasks ? toldData(userData).at(-1) : undefined,
        );
        const [message] = readTold(told).pointed;
        assert.equal(message?.words, NOTE[language]);
        const [field] = message.fields;
        assert.deepEqual([field?.question, field?.kind], [CITY, "textbox"]);
        assert.match(field?.ref ?? "none", /^e\d+$/u, "it was found in its own form");
        assert.deepEqual(posted(), []);
      } finally {
        writeFileSync(over, "");
        await app.close();
      }
    },
  );

void test("the app never came to the front while the tests ran", neverInFront);
