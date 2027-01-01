// The phone app's own code for the searches for jobs against the whole app (ARCHITECTURE §8): a list
// read at the computer, a look again from the phone while the person is elsewhere, a site whose yes
// was taken back, a new name, another AI, a job of a followed employer dismissed there, a no, and the
// one yes that puts two jobs in the phone's waiting line. No screen of the phone app runs here. The AI
// is the scripted stand-in, and the list is a made-up page of this computer (AGENTS.md, rule 8).
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts phone-find
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { plantCli } from "../../../../packages/harness-bridge/tests/cli/tool.ts";
import { jobCvs } from "../../../mobile/src/finds/cvs-of-jobs.ts";
import { LookDesk } from "../../../mobile/src/finds/look-desk.ts";
import { LookList } from "../../../mobile/src/finds/look-list.ts";
import type { LookShown } from "../../../mobile/src/finds/open-look.ts";
import { CvList } from "../../../mobile/src/jobs/cv-list.ts";
import { followEmployer, keepJobs, listEmployers } from "@applycalm/core/followed-employers";
import type { PhoneLink } from "@applycalm/core/phone-side/phone-link";
import { storageLayer } from "@applycalm/core/storage";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { freshFolder, LIMIT, providerRootOf, shown, STEP_MS, watchFront } from "./app.ts";
import {
  BOARD,
  ended,
  forms,
  judges,
  reads,
  titleOf,
  tomorrow,
  type Way,
} from "./find-again-steps.ts";
import { jobRow, openList, pressAndAgree, SITE } from "./find-jobs-steps.ts";
import { importTurn } from "./fit-steps.ts";
import { clock, startPhone } from "./phone-app.ts";
import { withPhone } from "./phone-person.ts";
import { HERE } from "./phone-steps.ts";
import { until } from "./until.ts";

const neverInFront = watchFront();
after(() => forms.close());

/** The searches on the phone, and the only one of them as the person opens it. */
async function searchOn(link: PhoneLink) {
  const list = new LookList(link);
  list.watched(true);
  const [row] = await until("the searches", () => list.shown().rows);
  assert.ok(row !== undefined, "The computer has a search");
  const open = new LookDesk(link, clock).look(row.id);
  open.listen(() => undefined);
  const settled = (what: string, fits: (now: LookShown) => boolean) =>
    until(what, () => {
      const now = open.shown();
      return !now.old && now.sending === undefined && fits(now) ? now : undefined;
    });
  await settled("the search", ({ look }) => look !== undefined);
  return { row, open, settled };
}
type Search = Awaited<ReturnType<typeof searchOn>>;

/** No picture is taken, as no screen of the phone app runs. */
const picture = async () => undefined;

const freshIn = (link: PhoneLink) => {
  const view = link.view();
  return view.state === "paired" ? (view.newJobs?.fresh ?? []) : [];
};

/** One press on the phone looks again, and the new job waits for the person until they saw it. */
async function looksAgain(link: PhoneLink, { open, settled }: Search): Promise<void> {
  await open.press({ kind: "again" });
  const { look } = await settled(
    "the end of the look",
    ({ look: now }) => now?.round !== undefined,
  );
  assert.deepEqual(look?.round, { read: 1, remaining: 0, whole: true });
  assert.deepEqual([look?.found, look?.jobs.length], [1, 3]);
  const [fresh] = await until("the news", () =>
    freshIn(link).length > 0 ? freshIn(link) : undefined,
  );
  assert.equal(fresh?.count, 1);
  open.inView(true);
  await until("the job to be seen", () => (freshIn(link).length === 0 ? true : undefined));
}

/** The yes for the site is the computer's to give, so the phone hears why nothing opened. */
async function needsYes(way: Way, { open, settled }: Search): Promise<void> {
  await way.page.evaluate((host) => window.applycalm.forgetSite(host), new URL(BOARD).host);
  await open.press({ kind: "again" });
  const { look } = await settled("the refusal", ({ look: now }) => now?.refused !== undefined);
  assert.equal(look?.refused, "needsYes");
  assert.deepEqual(
    look?.missed.map(({ site, why }) => [site, why]),
    [[new URL(BOARD).host, "needsYes"]],
  );
}

/** A new name given at the computer reaches the search the person has open on the phone. */
async function hearsItsName({ page }: Way, { row, settled }: Search): Promise<void> {
  const named = { search: row.id, name: "Maps by the sea" };
  await page.evaluate((change) => window.applycalm.renameSearch(change), named);
  await settled("the new name", ({ look }) => look?.name === named.name);
}

type Found = NonNullable<LookShown["look"]>["jobs"][number];

/** Has `job` of the search be a new one of an employer the person follows, and gives its id there. */
function followed(userData: string, { id, title, company }: Found): Promise<number> {
  const seeding = Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const at = { system: "lever", board: "kestrel-maps", name: company, words: "" } as const;
    // Due tomorrow, as the app at work would ask the real site for the jobs of one that is due.
    const employer = yield* followEmployer(at, Date.now() + 24 * 60 * 60 * 1000);
    yield* keepJobs(employer.id, []);
    yield* keepJobs(employer.id, [{ job: "k-1", title, place: "" }]);
    const address = "https://jobs.lever.co/kestrel-maps/k-1";
    yield* sql`UPDATE found_jobs SET address = ${address} WHERE id = ${Number(id)}`;
    return (yield* listEmployers)[0]?.jobs[0]?.id ?? assert.fail("The employer has no new job");
  });
  const workspace = storageLayer(join(userData, "workspace"));
  return Effect.runPromise(Effect.provide(seeding, workspace));
}

/** A no on the page of followed employers reaches the same job of the search the phone shows. */
async function hearsOfTheirJobs(
  { page, userData }: Way,
  link: PhoneLink,
  { open, settled }: Search,
): Promise<void> {
  const shared = open.shown().look?.jobs.at(-1);
  assert.ok(shared);
  const theirs = String(await followed(userData, shared));
  const at = () => {
    const view = link.view();
    return view.state === "paired" ? view.newJobs?.at : undefined;
  };
  const before = at();
  await page.evaluate((job) => window.applycalm.dismissFoundJob(job), theirs);
  await until("word of the change", () => {
    const now = at();
    return now === undefined || now === before ? undefined : true;
  });
  const refused = ({ look }: LookShown) => look?.jobs.find(({ id }) => id === shared.id)?.no;
  await settled("the no to it", (now) => refused(now) === true);
  // The person takes it back on the phone, so every job can start again.
  await open.press({ kind: "no", job: shared.id, title: shared.title, no: false });
  await settled("the job back in the list", (now) => refused(now) === false);
}

/** Another AI picked for the search at the computer reaches the phone, and so does the way back. */
async function hearsItsAgent(way: Way, { row, settled }: Search): Promise<void> {
  const { page, userData } = way;
  const bin = join(providerRootOf(userData), "bin");
  mkdirSync(bin, { recursive: true });
  plantCli(bin, "claude");
  await page.evaluate(async (search) => {
    // The app takes a model its tool has listed.
    await window.applycalm.getCliModels({ provider: "claude", fresh: true });
    await window.applycalm.pickSearchAgent({ search, cli: "claude", model: "claude/opus" });
  }, row.id);
  await settled("the new AI", ({ look }) => look?.agent?.provider === "claude");
  await page.evaluate((search) => window.applycalm.dropSearchAgent(search), row.id);
  await settled("the AI of Settings", ({ look }) => look?.agent?.provider === "codex");
}

/** The computer removes the search, and the phone keeps nothing of it on show. */
async function hearsItWent({ page }: Way, { row, open }: Search): Promise<void> {
  await page.evaluate((search) => window.applycalm.removeSearch(search), row.id);
  await until("the end of the search", () => open.shown().trouble === "gone" || undefined);
}

/** A no and its Undo, then the one yes for two jobs with a CV each. */
async function startsTwo(way: Way, link: PhoneLink, { row, open, settled }: Search): Promise<void> {
  const office = open.shown().look?.jobs.find(({ title }) => title === titleOf(way, "office"));
  assert.ok(office !== undefined);
  const { id: job, title } = office;
  await open.press({ kind: "no", job, title, no: true });
  await settled("the no", ({ look }) => look?.counts.out === 1);
  assert.deepEqual(open.shown().told, { kind: "saidNo", job, title });
  await open.press({ kind: "no", job, title, no: false });
  const { look } = await settled("the job back", ({ look: now }) => now?.counts.out === 0);
  const cvs = new CvList(link);
  cvs.watched(true);
  const own = await until("the CVs", () => cvs.shown().rows);
  const jobs = (look?.jobs ?? []).slice(0, 2);
  for (const { id } of jobs) open.tick(id);
  assert.ok(look?.agent);
  const yes = {
    jobs: jobCvs(jobs, own, new Map()).map(({ job: one, cv }) => ({ job: one.id, cv: cv.id })),
    adjust: false,
    goOn: false,
    to: look.agent,
  };
  await open.press({ kind: "start", yes });
  assert.deepEqual(open.shown().told, { kind: "started", count: 2 });
  await settled("their applications", ({ ticks }) => ticks.length === 0);
  const line = await until("the waiting line", () => {
    const view = link.view();
    return view.state === "paired" ? view.line : undefined;
  });
  assert.equal(line.entries.length, 1);
  const { searches, applications } = await way.page.evaluate(async () => ({
    searches: await window.applycalm.listLooks(),
    applications: await window.applycalm.listApplications(),
  }));
  assert.deepEqual([searches[0]?.id, applications.length], [row.id, 2]);
}

void test("the person looks again and starts two jobs from the phone", LIMIT, async () => {
  const end = join(freshFolder("phone-find-cues"), "end");
  const { app, say, phone, invite, folder } = await withPhone(
    "phone-find",
    "en",
    [
      importTurn("en"),
      reads("en", ["editor", "office"]),
      judges("en", ["editor", "office"]),
      reads("en", ["ui"]),
      judges("en", ["ui"]),
      // The first application stays at work, so the second one waits in the line.
      { calls: [], endsWhen: end },
    ],
    { start: { ...HERE, siteHere: SITE } },
  );
  phone.leave();
  const { page } = app;
  const way: Way = { userData: folder, app, page, say, language: "en", picture };
  const { link } = await startPhone(phone.own, invite);
  try {
    await page.goto("applycalm://app/index.html#find/new");
    await openList(page, say, `${BOARD}?board-en`);
    await pressAndAgree(page, say);
    await shown(jobRow(page, titleOf(way, "editor")), { timeout: STEP_MS });
    await ended(way);
    await tomorrow(way);
    // The person is elsewhere in the app, or away from the computer.
    await page.goto("applycalm://app/index.html#cvs");
    await until("the connection", () => link.isOpen() || undefined);
    const search = await searchOn(link);
    const [first] = search.open.shown().look?.jobs ?? [];
    assert.ok(first?.sites[0]?.address.startsWith(new URL(BOARD).origin));
    await looksAgain(link, search);
    await needsYes(way, search);
    await hearsItsName(way, search);
    await hearsItsAgent(way, search);
    await hearsOfTheirJobs(way, link, search);
    await startsTwo(way, link, search);
    await hearsItWent(way, search);
  } finally {
    writeFileSync(end, "");
    link.back();
    await app.close();
  }
});

void test("the app never came to the front while the tests ran", neverInFront);
