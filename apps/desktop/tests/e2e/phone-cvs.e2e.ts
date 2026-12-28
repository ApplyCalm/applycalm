// The phone app's own code for the person's CVs against the whole app (ARCHITECTURE §8): the list
// with its small pictures, the pages, a change of the title that the computer then shows, a change
// on both that is not saved over, the file employers get, and the removal. The AI is the scripted
// stand-in. Made-up data only (AGENTS.md, rule 8).
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts phone-cvs
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Page } from "playwright-core";
import { CvCovers, coverOf } from "../../../mobile/src/jobs/cv-covers.ts";
import { typing } from "../../../mobile/src/jobs/cv-draft.ts";
import { CvDesk } from "../../../mobile/src/jobs/cv-desk.ts";
import { CvList } from "../../../mobile/src/jobs/cv-list.ts";
import { CvPages } from "../../../mobile/src/jobs/cv-pages.ts";
import type { CvShown } from "../../../mobile/src/jobs/open-cv.ts";
import type { PhoneLink } from "../../../mobile/src/link/phone-link.ts";
import { LIMIT, shown, watchFront } from "./app.ts";
import { importTurn } from "./fit-steps.ts";
import { startPhone } from "./phone-app.ts";
import { withPhone } from "./phone-person.ts";
import { until } from "./until.ts";

const neverInFront = watchFront();

/** The CV `id` as the person has it open on the phone. */
function opensCv(link: PhoneLink, id: string) {
  const cv = new CvDesk(link).cv(id);
  cv.listen(() => undefined);
  const settled = (what: string, fits: (now: CvShown) => boolean = () => true) =>
    until(what, () => {
      const now = cv.shown();
      return !now.old && now.sending === undefined && fits(now) ? now : undefined;
    });
  const types = (title: string) => {
    const { draft } = cv.shown();
    assert.ok(draft !== undefined, "The form is open");
    cv.write(typing(draft, { title }));
  };
  return { cv, settled, types };
}

/** The person at the computer gives the CV `id` another title and summary there. */
const changesThere = (page: Page, id: string, title: string) =>
  page.evaluate(
    async ([cv, next]) => {
      const form = await window.applycalm.cvToEdit(cv);
      if (form === null) throw new Error("The CV is there");
      const { printable: _printable, choices: _choices, ...input } = form;
      await window.applycalm.saveCv({ ...input, title: next, summary: "Written there." });
    },
    [id, title] as const,
  );

const titleThere = (page: Page, id: string) =>
  page.evaluate(
    async (cv) => (await window.applycalm.listCvs()).find((one) => one.id === cv)?.title,
    id,
  );

/** The list with the small picture of each CV, and all of one CV's pages. */
async function looksThrough(link: PhoneLink) {
  const list = new CvList(link);
  list.watched(true);
  const rows = await until("the list", () => list.shown().rows);
  assert.deepEqual(rows.map(({ name }) => name).toSorted(), ["Maps", "Support"]);
  assert.ok(rows.every(({ sendsOwn }) => sendsOwn === true));
  const covers = new CvCovers(link.ask);
  covers.want(rows.map(({ id }) => ({ id, own: true })));
  const first = await until("the picture", () => coverOf(covers.shown(), "2", true));
  const pages = new CvPages(link.ask, { id: "2", own: true });
  pages.want([1]);
  const page = await until("the page", () => pages.shown().pictures.get(1));
  assert.equal(page.jpeg, first);
  const made = new CvPages(link.ask, { id: "2", own: false });
  made.want([1]);
  const print = await until("the print", () => made.shown().pictures.get(1));
  assert.ok(print.text.includes("Support engineer"));
  return list;
}

void test(
  "a CV changed on the phone is changed on the computer, and a change there is not saved over",
  LIMIT,
  async () => {
    const { app, phone, invite } = await withPhone("phone-cvs", "en", [importTurn("en")]);
    phone.leave();
    const { link } = await startPhone(phone.own, invite);
    try {
      await until("the connection", () => link.isOpen() || undefined);
      const list = await looksThrough(link);
      const { cv, settled, types } = opensCv(link, "2");
      const opened = await settled("the CV");
      assert.equal(opened.cv?.file?.goes, true);

      cv.edit();
      types("Support lead");
      await cv.save();
      const saved = await settled("the save", ({ told }) => told === "savedMade");
      // Their own file has no such change, so ApplyCalm's PDF goes from now on.
      assert.deepEqual([saved.draft, saved.cv?.file?.goes], [undefined, false]);
      await app.page.goto("applycalm://app/index.html#cv/2");
      await shown(app.page.getByText("Support lead").first());

      cv.edit();
      await changesThere(app.page, "2", "Support manager");
      types("Helpdesk lead");
      await cv.save();
      const refused = await settled("the refusal", ({ told }) => told === "changedSince");
      assert.equal(await titleThere(app.page, "2"), "Support manager");
      assert.deepEqual(refused.draft?.theirs, { title: "Support manager" });
      assert.equal(refused.draft?.form.title, "Helpdesk lead");
      assert.equal(refused.draft?.form.summary, "Written there.");
      await cv.save();
      await settled("the second save", ({ told }) => told === "saved");
      assert.equal(await titleThere(app.page, "2"), "Helpdesk lead");
      // The CVs page was open all along. It reads again as its window comes back to the front.
      await app.page.evaluate(() => window.dispatchEvent(new Event("focus")));
      await shown(app.page.getByText("Helpdesk lead").first());

      await cv.send(true);
      await settled("the choice of the file", (now) => now.cv?.file?.goes === true);
      await cv.remove();
      await settled("the removal", ({ end }) => end === "removed");
      list.watched(false);
      list.watched(true);
      await until("the shorter list", () => list.shown().rows?.length === 1 || undefined);
      assert.equal(await titleThere(app.page, "2"), undefined);
    } finally {
      link.back();
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
