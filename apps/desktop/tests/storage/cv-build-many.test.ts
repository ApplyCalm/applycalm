// A page with as many entries as the agent may give, one of them a job My profile holds, whose new
// line becomes an entry of its own (ARCHITECTURE §7, step 1). Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { listCvs } from "@applycalm/core/cvs";
import { addEntry, listEntries } from "@applycalm/core/profile";
import { removeEntry } from "@applycalm/core/remove";
import { Schema } from "effect";
import { CvEditInputSchema } from "../../src/shared/cvs.ts";
import { ImportSaveSchema } from "../../src/shared/import-review.ts";
import {
  appIn,
  newFolder,
  PAGE_SAVE,
  pageOf,
  propose,
  readsPage,
  reviewOf,
  ROLE,
  SITE,
} from "./cv-build-setup.ts";
import { LIMIT } from "./kept-import.ts";

const LINE = "Answered the phones";
const names = Array.from({ length: 499 }, (_, at) => `Garden plan ${String(at + 1000)}`);
const project = (title: string) => ({
  ...ROLE,
  id: title.replaceAll(" ", "-"),
  type: "project",
  org: "",
  title,
  startDate: null,
  endDate: null,
  bullets: [],
  files: [SITE],
});
const TEXT = [
  "Rana Example",
  "Support engineer at Orchard Lane, 2021 to now",
  LINE,
  ...names,
  "rana@example.com",
].join("\n");

void test(
  "a full page and a new line for a job of My profile come back after a restart and are saved",
  LIMIT,
  async () => {
    const folder = newFolder();
    const entries = [{ ...ROLE, bullets: [LINE] }, ...names.map(project)];
    const app = await appIn(folder, { turns: [[propose(SITE, { entries })]], page: pageOf(TEXT) });
    const job = await app.workspace(
      addEntry({
        type: "role",
        org: ROLE.org,
        title: ROLE.title,
        startDate: ROLE.startDate,
        endDate: ROLE.endDate,
        bullets: [],
        skills: [],
        useInCvs: true,
        roleId: null,
      }),
    );
    await readsPage(app);
    await reviewOf(app);
    await app.closes();
    assert.deepEqual(app.heard, []);

    const next = await appIn(folder);
    const idsIn = async () =>
      (await reviewOf(next)).review.groups.flatMap((group) => group.entries.map(({ id }) => id));
    assert.equal((await idsIn()).length, 500);
    // Without the job in My profile, the review offers it too.
    await next.workspace(removeEntry(job));
    const keep = await idsIn();
    assert.equal(keep.length, 501);
    const input = Schema.decodeUnknownSync(ImportSaveSchema)({ ...PAGE_SAVE, keep });
    assert.equal((await next.kept.save(input)).kind, "saved");
    assert.equal((await next.workspace(listEntries)).length, 501);
    const [cv] = await next.workspace(listCvs);
    assert.equal(cv?.entryIds.length, 501);
    const shown = {
      id: "1",
      name: "Support",
      language: "en",
      title: "",
      summary: "",
      skillOrder: [],
    };
    const edit = {
      ...shown,
      template: "clean-classic",
      mark: "0".repeat(64),
      entries: cv.entryIds.map(String),
    };
    assert.deepEqual(Schema.decodeUnknownSync(CvEditInputSchema)(edit), edit);
  },
);
