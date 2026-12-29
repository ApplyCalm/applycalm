// What a CV built with the agent adds to a job My profile has (ARCHITECTURE §7, step 1): one the
// person keeps out of their CVs, one that gets skills alone, one that is removed, and ids of the
// agent's that look like ApplyCalm's own. Also dates that can't both be right. Made-up data only
// (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { listCvs } from "@applycalm/core/cvs";
import { addEntry, listEntries, updateEntry } from "@applycalm/core/profile";
import { removeEntry } from "@applycalm/core/remove";
import {
  type App,
  appIn,
  asksFor,
  DID,
  FROM_PAGE,
  newFolder,
  NO_CONTACT,
  PAGE_SAVE,
  pageOf,
  propose,
  readsPage,
  reviewOf,
  ROLE,
  savesPage,
  SITE,
} from "./cv-build-setup.ts";
import { LIMIT } from "./kept-import.ts";

const ANSWERS = "Your answers";
const LINE = "counted the coins each night";
const BANK = {
  type: "role",
  org: "Kestrel Bank",
  title: "Clerk",
  startDate: "2015",
  endDate: "2016",
  bullets: [],
  skills: [],
  useInCvs: false,
  roleId: null,
} as const;
const given = { ...ROLE, id: "bank", org: BANK.org, title: BANK.title, bullets: [LINE] };
const dated = { ...given, startDate: "2015", endDate: "2016" };

const keptIn = (groups: readonly { readonly entries: readonly { readonly id: string }[] }[]) =>
  groups.flatMap(({ entries }) => entries.map(({ id }) => id));

/** Nothing of the bank is in a CV, for employers or an agent, and My profile has the line. */
async function staysOut(app: App, bank: number) {
  const entries = await app.workspace(listEntries);
  const line = entries.find(({ bullets }) => bullets.includes(LINE));
  assert.deepEqual([line?.roleId, line?.useInCvs], [bank, false]);
  for (const { entryIds } of await app.workspace(listCvs))
    assert.ok(!entryIds.includes(line?.id ?? 0) && !entryIds.includes(bank));
}

void test("a page's line on a job kept out of CVs stays out of them too", LIMIT, async () => {
  const text = [
    "Rana Example",
    "Support engineer at Orchard Lane, 2021 to now",
    `Clerk at Kestrel Bank, 2015 to 2016: ${LINE}`,
    "rana@example.com",
  ].join("\n");
  const app = await appIn(newFolder(), {
    turns: [
      [
        propose(SITE, {
          entries: [
            { ...ROLE, bullets: [] },
            { ...dated, files: [SITE] },
          ],
        }),
      ],
      asksFor(DID),
    ],
    page: pageOf(text),
  });
  const bank = await app.workspace(addEntry(BANK));
  await readsPage(app);
  const { review } = await reviewOf(app);
  assert.deepEqual(
    review.groups.map(({ org, keptOut }) => [org, keptOut]),
    [
      ["Orchard Lane", undefined],
      ["Kestrel Bank", true],
    ],
  );
  await app.kept.save({ ...PAGE_SAVE, keep: keptIn(review.groups) });
  await staysOut(app, bank);
  await app.build.ask(app.agent());
  assert.ok(app.told[1] && !/Kestrel|coins/u.test(app.told[1]));
});

void test("an answer about a job kept out of CVs stays out of them too", LIMIT, async () => {
  const answer = `As a Clerk at Kestrel Bank, 2015 to 2016, I ${LINE}`;
  const app = await appIn(newFolder(), {
    turns: [
      FROM_PAGE,
      asksFor(DID),
      [
        propose(ANSWERS, {
          cv: { title: "", contact: NO_CONTACT },
          entries: [{ ...dated, files: [ANSWERS] }],
        }),
      ],
    ],
  });
  const bank = await app.workspace(addEntry(BANK));
  await savesPage(app);
  await app.build.ask(app.agent());
  app.build.answer({ at: 0, answer: null });
  app.build.answer({ at: 1, answer });
  app.build.send(app.agent());
  const { review } = await reviewOf(app);
  assert.equal(review.groups[0]?.keptOut, true);
  await app.kept.save({ cvs: [], contact: {}, keep: keptIn(review.groups) });
  await staysOut(app, bank);
});

void test("an entry kept out of CVs since goes to no agent that looks at one", LIMIT, async () => {
  const app = await appIn(newFolder(), { turns: [FROM_PAGE, asksFor(DID)] });
  await savesPage(app);
  const [job] = await app.workspace(listEntries);
  assert.ok(job);
  const { id, ...entry } = job;
  await app.workspace(updateEntry(id, { ...entry, useInCvs: false }));
  await app.build.ask(app.agent());
  assert.ok(app.told[1] && !app.told[1].includes("Orchard Lane"));
});

void test("skills alone join their job under its own title", LIMIT, async () => {
  const app = await appIn(newFolder(), {
    turns: [
      FROM_PAGE,
      asksFor(DID),
      [
        propose(ANSWERS, {
          cv: { title: "", contact: NO_CONTACT },
          entries: [{ ...ROLE, id: "x", bullets: [], skills: ["Excel"], files: [ANSWERS] }],
        }),
      ],
    ],
  });
  await savesPage(app);
  await app.build.ask(app.agent());
  app.build.answer({ at: 0, answer: null });
  app.build.answer({ at: 1, answer: "I used Excel" });
  app.build.send(app.agent());
  const { review } = await reviewOf(app);
  await app.kept.save({ cvs: [], contact: {}, keep: keptIn(review.groups) });
  const [cv] = await app.workspace(listCvs);
  const added = (await app.workspace(listEntries)).find(({ skills }) => skills.includes("Excel"));
  assert.ok(cv?.entryIds.includes(added?.id ?? 0));
  // The print leaves out a line that only repeats the job's title (cv-printable.test.ts).
  assert.deepEqual([added?.title, added?.bullets], ["Support engineer", []]);
});

void test(
  "an entry the agent calls like ApplyCalm's own addition is another one",
  LIMIT,
  async () => {
    const text =
      "Rana Example\nSupport engineer at Orchard Lane, 2021 to now\nWrote help pages.\nHelp desk\nrana@example.com";
    const job = { ...ROLE, bullets: ["Wrote help pages."] };
    const desk = { ...job, id: "orchard-more", type: "project", title: "Help desk", bullets: [] };
    const app = await appIn(newFolder(), {
      turns: [[propose(SITE, { entries: [job, desk] })]],
      page: pageOf(text),
    });
    const { org, title, startDate, endDate } = ROLE;
    const held = { ...BANK, org, title, startDate, endDate, useInCvs: true };
    await app.workspace(addEntry(held));
    await readsPage(app);
    const { review } = await reviewOf(app);
    const ids = keptIn(review.groups);
    assert.deepEqual([ids.length, new Set(ids).size], [2, 2]);
    await app.kept.save({ ...PAGE_SAVE, keep: ids });
    const titles = (await app.workspace(listEntries)).map((one) => one.title);
    assert.deepEqual(titles.toSorted(), ["Help desk", "Support engineer", "Wrote help pages."]);
  },
);

void test("two dates the page writes are not saved the wrong way round", LIMIT, async () => {
  const text = `Rana Example\nSupport engineer at Orchard Lane, 2020 to 2021\nrana@example.com`;
  const app = await appIn(newFolder(), {
    turns: [[propose(SITE, { entries: [{ ...ROLE, startDate: "2021", endDate: "2020" }] })]],
    page: pageOf(text),
  });
  await readsPage(app);
  const { review } = await reviewOf(app);
  assert.equal(review.groups[0]?.entries[0]?.askedEnd, "2020");
  assert.equal((await app.kept.save(PAGE_SAVE)).kind, "refused");
  assert.deepEqual(await app.workspace(listEntries), []);
  const saved = await app.kept.save({ ...PAGE_SAVE, ends: [{ id: "orchard", end: "now" }] });
  assert.equal(saved.kind, "saved");
  assert.equal((await app.workspace(listEntries))[0]?.endDate, null);
});

void test("an end is asked about once My profile no longer holds the job", LIMIT, async () => {
  const app = await appIn(newFolder(), {
    turns: [[propose(SITE, { entries: [{ ...ROLE, endDate: "2023" }] })]],
  });
  const job = { ...BANK, org: ROLE.org, title: ROLE.title, startDate: "2021" };
  const id = await app.workspace(addEntry({ ...job, endDate: null }));
  await readsPage(app);
  const asked = async () =>
    (await reviewOf(app)).review.groups.flatMap(({ entries }) =>
      entries.flatMap(({ askedEnd }) => askedEnd ?? []),
    );
  assert.deepEqual(await asked(), [], "the job has its own end");
  await app.workspace(removeEntry(id));
  assert.deepEqual(await asked(), ["2023"]);
});
