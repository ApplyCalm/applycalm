// A CV file from the phone against the whole app (ARCHITECTURE §8), by the phone app's own code: the
// computer's page shows it, a file that is no CV and a change on the computer add none, and the
// person changes back to ApplyCalm's PDF. The AI is the scripted stand-in. Made-up data only
// (AGENTS.md, rule 8).
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts phone-file
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { CvDesk } from "../../../mobile/src/jobs/cv-desk.ts";
import { CvPages } from "../../../mobile/src/jobs/cv-pages.ts";
import type { CvShown } from "../../../mobile/src/jobs/open-cv.ts";
import { LIMIT, shown, watchFront } from "./app.ts";
import { importTurn } from "./fit-steps.ts";
import { startPhone } from "./phone-app.ts";
import { withPhone } from "./phone-person.ts";
import { until } from "./until.ts";

const neverInFront = watchFront();
/** A file as the phone gives it once the person picked it. */
const picked = (name: string, bytes: Uint8Array) => ({ name, reading: Promise.resolve(bytes) });
const digestOf = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
const CV = readFileSync(
  new URL("../../../../packages/resume-engine/tests/fixtures/cv.docx", import.meta.url),
);
const PDF = readFileSync(
  new URL("../../../../packages/resume-engine/tests/fixtures/cv.pdf", import.meta.url),
);

void test(
  "a file from the phone goes to employers, and the person can change back",
  LIMIT,
  async () => {
    const { app, phone, invite } = await withPhone("phone-file", "en", [importTurn("en")]);
    phone.leave();
    const { link } = await startPhone(phone.own, invite);
    try {
      await until("the connection", () => link.isOpen() || undefined);
      const cv = new CvDesk(link).cv("2");
      cv.listen(() => undefined);
      const settled = (what: string, fits: (now: CvShown) => boolean = () => true) =>
        until(what, () => {
          const now = cv.shown();
          return !now.old && now.sending === undefined && fits(now) ? now : undefined;
        });
      const markNow = async () => {
        const mark = (await settled("the CV")).cv?.mark;
        return mark ?? assert.fail("The CV is there");
      };
      const first = await markNow();
      await cv.give(picked("Rana 2026.pdf", PDF), first);
      const added = await settled("the file", ({ told }) => told === "fileAdded");
      const digest = digestOf(PDF);
      const file = { name: "Rana 2026.pdf", kind: "pdf", hasText: true, goes: true, digest };
      assert.deepEqual(added.cv?.file, file);
      const pages = new CvPages(link.ask, { id: "2", own: true });
      pages.want([1]);
      await until("its first page", () => pages.shown().pictures.get(1));
      await app.page.goto("applycalm://app/index.html#cv/2");
      await shown(app.page.getByText("Rana 2026.pdf").first());

      // The phone still names the CV as it was before that file.
      await cv.give(picked("Rana.docx", CV), first);
      await settled("the refusal", ({ told }) => told === "fileChanged");
      const notes = new TextEncoder().encode("Just some notes");
      await cv.give(picked("notes.pdf", notes), await markNow());
      const refused = await settled("the wrong file", ({ told }) => told === "fileNotCv");
      assert.deepEqual(refused.cv?.file, file);

      await cv.give(picked("Rana.docx", CV), await markNow());
      await settled("the Word file", (now) => now.cv?.file?.kind === "docx");
      await app.page.evaluate(() => window.dispatchEvent(new Event("focus")));
      await shown(app.page.getByText("Rana.docx").first());
      await cv.send(false);
      await settled("ApplyCalm's PDF", (now) => now.cv?.file?.goes === false);
    } finally {
      link.back();
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
