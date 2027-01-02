// A new CV from a file on the phone against the whole app (ARCHITECTURE §8), by the phone app's own
// code: the scripted AI reads the file, the person corrects one entry, leaves others out and saves,
// and a review begun on the phone is finished on the computer. Made-up data only (AGENTS.md, rule 8).
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts phone-new-cv
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { PhoneCvs } from "@applycalm/core/phone-link/cvs";
import { Schema } from "effect";
import { FileWay } from "../../../mobile/src/jobs/cv-file.ts";
import { NewCv, type NewCvShown } from "../../../mobile/src/jobs/new-cv.ts";
import { LIMIT, shown, watchFront } from "./app.ts";
import { importTurn } from "./fit-steps.ts";
import { startPhone } from "./phone-app.ts";
import { withPhone } from "./phone-person.ts";
import { until } from "./until.ts";

const neverInFront = watchFront();
const FILE = "Rana 2027.pdf";
const PDF = readFileSync(
  new URL("../../../../packages/resume-engine/tests/fixtures/cv.pdf", import.meta.url),
);
const fileOf = (name: string, bytes: Uint8Array) => ({
  name,
  reading: Promise.resolve(new Uint8Array(bytes)),
});
const picked = fileOf(FILE, PDF);
const DAMAGED = fileOf("Broken.pdf", PDF.subarray(0, 3000));
const OTHER = fileOf("Rana 2028.pdf", Buffer.concat([PDF, Buffer.from("\n")]));
const LINK = "https://rana.example/maps";
const entry = (id: string, fields: object) => ({
  id,
  type: "project",
  org: "Orchard Lane",
  title: "",
  startDate: null,
  endDate: null,
  bullets: [],
  skills: [],
  files: [FILE],
  ...fields,
});
/** What the AI finds in the phone's file: a job with two entries, a study and contact facts. */
const FOUND = {
  cvs: [
    {
      file: FILE,
      language: "en",
      name: "Orchard",
      title: "Support engineer",
      summary: "Helps people who are stuck.",
      contact: {
        fullName: "Rana Example",
        email: "rana@example.com",
        phone: "+44 7700 900127",
        location: "Leeds",
        links: [LINK],
      },
      entryIds: ["job", "help", "desk", "degree"],
    },
  ],
  entries: [
    entry("job", {
      type: "role",
      title: "Support engineer",
      startDate: "2024-02",
      bullets: ["Answered the front desk."],
    }),
    entry("help", { title: "Help pages", bullets: ["Wrote the help pages.", "Cut refunds."] }),
    entry("desk", { title: "Desk rota", bullets: ["Planned the rota."] }),
    entry("degree", {
      type: "education",
      org: "Leeds Arts",
      title: "BA in Design",
      startDate: "2015",
      endDate: "2018",
    }),
  ],
};
const FOUND_TURN = { calls: [{ name: "ac_profile_import_propose", arguments: FOUND }] };
const readCvs = Schema.decodeUnknownSync(PhoneCvs);

/** The app with two CVs, and a phone whose file the scripted AI has read. */
async function reviewed(name: string) {
  const { app, say, phone, invite } = await withPhone(name, "en", [importTurn("en"), FOUND_TURN]);
  phone.leave();
  const { link } = await startPhone(phone.own, invite);
  await until("the connection", () => link.isOpen() || undefined);
  const cv = new NewCv(link, new FileWay());
  cv.listen(() => undefined);
  const settled = (what: string, fits: (now: NewCvShown) => boolean) =>
    until(what, () => {
      const now = cv.shown();
      return !now.old && now.sending === undefined && fits(now) ? now : undefined;
    });
  await settled("that there is no import", ({ now }) => now?.kind === "none");
  await cv.give(picked);
  await settled("the file", ({ now }) => now?.kind === "file" && now.opening === undefined);
  await cv.read();
  const { draft } = await settled("the review", (now) => now.draft !== undefined);
  assert.ok(draft !== undefined);
  const listed = async () => {
    const end = await link.ask("listCvs");
    assert.ok(end.state === "done");
    return readCvs(end.value).cvs;
  };
  return { app, say, link, cv, settled, listed, review: draft.base.review };
}

void test("a file from the phone becomes a CV with what the person kept of it", LIMIT, async () => {
  const { app, link, cv, settled, listed, review } = await reviewed("phone-new-cv");
  try {
    assert.deepEqual(review.contact, [
      { field: "phone", choices: ["+44 7700 900127", ""] },
      { field: "location", choices: ["Leeds", ""] },
    ]);
    assert.deepEqual(review.whole?.links, [LINK]);
    assert.equal((await listed()).length, 2);

    cv.write("cv-0-name", "Front desk");
    cv.write("contact-location", "");
    cv.write("entry-help-text", "Wrote the help pages.");
    cv.write("keep-desk", "");
    cv.write("keep-degree", "");
    await cv.save();
    const { end } = await settled("the Save", (now) => now.end !== undefined);
    assert.ok(end?.how === "saved" && end.here && end.cv !== null);
    const made = (await listed()).find(({ id }) => id === end.cv);
    // A file that says more than what was kept goes to nobody.
    assert.deepEqual([made?.name, made?.sendsOwn], ["Front desk", undefined]);

    await app.page.goto("applycalm://app/index.html#profile");
    await shown(app.page.getByText("Help pages").first());
    await shown(app.page.getByText("+44 7700 900127").first());
    const page = await app.page.locator("body").innerText();
    for (const gone of ["Desk rota", "BA in Design", "Cut refunds", "Leeds"])
      assert.ok(!page.includes(gone), gone);

    cv.begin();
    await settled("the import to be over", ({ now }) => now?.kind === "none");
    await cv.give(DAMAGED);
    const turned = await settled("the word on it", (now) => (now.told ?? now.end) !== undefined);
    assert.deepEqual([turned.told, turned.end], ["fileUnopened", undefined]);
    for (const file of [picked, OTHER]) {
      await cv.give(file);
      const isThere = ({ now, end: over }: NewCvShown) =>
        over !== undefined || (now?.kind === "file" && now.file.name === file.name);
      assert.equal((await settled("the next file", isThere)).end, undefined);
    }
  } finally {
    link.back();
    await app.close();
  }
});

void test(
  "a review begun on the phone is finished on the computer, which shows all of it",
  LIMIT,
  async () => {
    const { app, say, link, cv, settled, listed } = await reviewed("phone-new-cv-there");
    try {
      cv.write("keep-help", "");
      await app.page.goto("applycalm://app/index.html#cv");
      await shown(app.page.getByText(say("import.elsewhereWaits")));
      await app.page.getByRole("link", { name: say("import.elsewhereOpen") }).click();
      await shown(app.page.getByText(say("import.found")));
      for (const text of ["Helps people who are stuck.", LINK, "Leeds Arts"])
        await shown(app.page.getByText(text).first());
      await app.page.getByRole("checkbox", { name: LINK }).click();
      await app.page.getByRole("button", { name: say("import.save") }).click();
      const { end } = await settled("the Save there", (now) => now.end !== undefined);
      assert.deepEqual([end?.how, end?.here, end?.changed], ["saved", false, true]);
      assert.equal((await listed()).length, 3);
      await app.page.goto("applycalm://app/index.html#profile");
      await shown(app.page.getByText("Help pages").first());
      assert.ok(!(await app.page.locator("body").innerText()).includes(LINK));
    } finally {
      link.back();
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
