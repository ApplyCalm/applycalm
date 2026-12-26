import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, setPageSize, shown, watchFront } from "./app.ts";
import { boxOf, counted, fieldOf, findFacts, openFind } from "./find-steps.ts";
import {
  appWith,
  attachmentShot,
  FIT_TURN,
  IMPORT_TURN,
  importCvs,
  STRENGTH,
  toFitCard,
} from "./fit-steps.ts";
import { firstTurnCalls, JOB } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";
import { drawnPng, holds, pick, png } from "./picture-steps.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const shots = join(import.meta.dirname, "../../dist/e2e/draft-room");
mkdirSync(shots, { recursive: true });
const link = forms.pageUrl("employer");
const form = forms.pageUrl("greenhouse");
const company =
  "Orchard Lane Community Gardens and Landscape Planning Cooperative for Schools and Neighbourhoods in the Northern District";

for (const language of ["en", "ar"] as const) {
  for (const task of ["tailor", "find"] as const) {
    void test(
      `in ${language}, a tall draft leaves room to ${task} in a short window`,
      LIMIT,
      async () => {
        const calls = firstTurnCalls(form).map((call) =>
          call.name === "ac_job_record" && task === "tailor"
            ? { ...call, arguments: { ...JOB, company } }
            : call,
        );
        const app = await appWith(`draft-room-${language}-${task}`, language, [
          IMPORT_TURN,
          { calls },
          FIT_TURN,
        ]);
        const { page } = app;
        const say = messagesOf(language);
        try {
          await importCvs(page);
          await setPageSize(page, { width: 1280, height: 640 });
          const card = await toFitCard(page, say, { link, form });
          await pick(page, [png("form.png", await drawnPng(page, "Question"))]);
          await holds(page, say, 1);
          await boxOf(page, say).fill((language === "en" ? "Example\n" : "مثال\n").repeat(24));
          await shown(page.locator("#draft-files-note"));
          const path = join(shots, `${language}-${task}.png`);
          if (task === "find") {
            await openFind(page, say);
            await fieldOf(page, say).fill(STRENGTH);
            await counted(page, 1);
            await attachmentShot(page, path);
            assert.ok((await findFacts(page)).inView, "The match must clear the Find bar");
          } else {
            const tailor = card.getByRole("button", { name: say("fit.tailor") });
            await tailor.evaluate((button) => button.scrollIntoView({ block: "nearest" }));
            await shown(tailor);
            await attachmentShot(page, path);
            assert.ok(
              await tailor.evaluate((button) => {
                const feed = button.closest("[data-part=feed]")?.getBoundingClientRect();
                const own = button.getBoundingClientRect();
                // A scroll stops up to half a pixel from the place it is asked for.
                return (
                  feed !== undefined && own.top >= feed.top - 0.5 && own.bottom <= feed.bottom + 0.5
                );
              }),
              "The whole Tailor and fill button must fit",
            );
          }
        } finally {
          await app.close();
        }
      },
    );
  }
}

void test("the app never came to the front while the tests ran", neverInFront);
