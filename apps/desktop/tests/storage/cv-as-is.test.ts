// The CV the person chose in a list of jobs, to go as it is (ARCHITECTURE §7, step 2). Made-up data
// only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { addApplication, recordJob } from "@applycalm/core/applications";
import { keepOriginal, withOriginals } from "@applycalm/core/cv-originals";
import { dueTurn, proposeCv } from "@applycalm/core/fit";
import { addedByYes, type JobYes } from "@applycalm/core/job-yes";
import { endRun, proposeRoute, runsOf, startRun } from "@applycalm/core/runs";
import { sendsAsIs } from "../../src/main/cv-as-is.ts";
import { goOn, type NextTurns } from "../../src/main/job-next.ts";
import type { AnyScope } from "../../src/main/job-run.ts";
import { tailoredView } from "../../src/main/cv-approve.ts";
import type { Workspace } from "../../src/main/workspace.ts";
import { waiting } from "./approval-setup.ts";

const LINK = "https://jobs.example.com/maps-2";
const PDF = new TextEncoder().encode("%PDF-1.7 a made-up print");
const OWN = new TextEncoder().encode("%PDF-1.7 a made-up CV");
const FIT = { strengths: [], gaps: [] };

const noTurn = () => assert.fail("No turn is due");

/** What the turns need, where none is due but those `given`. */
const turnsWith = (
  given: { readonly workspace: Workspace; readonly folder: string } & Partial<NextTurns>,
): NextTurns => ({
  changed: () => undefined,
  playbooks: [],
  appLanguage: () => "en",
  runTurn: noTurn,
  runIfIdle: noTurn,
  ...given,
});

/** A person with one CV, and an application their yes to a job of a list started. */
async function chosen(given: Partial<JobYes> = {}) {
  const { folder, workspace, messages, cv, exclude } = await waiting();
  const job = {
    company: "Tallbird",
    role: "Map editor",
    description: "Edit maps.",
    language: "en",
  };
  const untitled = { company: null, roleTitle: null, location: null, sourceUrl: LINK };
  const start = async () => {
    const adding = addApplication({ ...untitled, status: "in_progress" });
    const yes = { cv, adjust: false, gap: "No Rust", goOn: false, ...given };
    const application = await workspace(addedByYes(yes, adding));
    await workspace(recordJob(folder, application, job));
    const run = await workspace(startRun(application, "codex"));
    await workspace(proposeRoute(run, { kind: "board_only", evidence: "Only on the board." }));
    await workspace(endRun(run, "ended"));
    return application;
  };
  const proposes = async (application: number) => {
    const run = await workspace(startRun(application, "codex"));
    await workspace(proposeCv(run, { cv, reasons: ["Maps"], fit: FIT }));
    await workspace(endRun(run, "ended"));
  };
  const files = { workspace, folder, messages, faces: () => Promise.resolve([]) };
  const sends = sendsAsIs(files, () => Promise.resolve(PDF));
  const kindsOf = async (application: number) =>
    (await workspace(runsOf(application))).flatMap((run) => run.events.map(({ kind }) => kind));
  const dueNow = (application: number) => workspace(dueTurn(application));
  return { folder, workspace, files, cv, exclude, start, proposes, sends, kindsOf, dueNow };
}

void test("a CV to go as it is is approved with no change and no turn", async () => {
  const { start, proposes, sends, kindsOf, dueNow } = await chosen();
  const application = await start();
  assert.equal(await sends(application), undefined);
  await proposes(application);
  assert.equal(await sends(application), "approved");
  assert.deepEqual((await kindsOf(application)).slice(-4), [
    "fit",
    "cvChoice",
    "tailor",
    "tailorApproved",
  ]);
  assert.equal(await dueNow(application), "pack");
});

void test("the person's own file goes where it goes with that CV", async () => {
  const { folder, workspace, cv, start, proposes, sends } = await chosen();
  const file = { name: "Rana Example.pdf", kind: "pdf", bytes: OWN, hasText: true } as const;
  await workspace(withOriginals(folder, keepOriginal(folder, cv, file)));
  const application = await start();
  await proposes(application);
  assert.equal(await sends(application), "approved");
  const events = (await workspace(runsOf(application))).flatMap((run) => run.events);
  const approved = events.findLast((event) => event.kind === "tailorApproved");
  assert.match(approved?.kind === "tailorApproved" ? approved.file : "", /Rana/);
});

void test("a CV that changed since the yes waits for the person on its card", async () => {
  const { workspace, exclude, start, proposes, sends, kindsOf, dueNow } = await chosen();
  const application = await start();
  await proposes(application);
  await exclude(workspace);
  assert.equal(await sends(application), "waits");
  assert.equal((await kindsOf(application)).at(-1), "tailor");
  assert.equal(await dueNow(application), "none");
});

void test("a CV that did not print waits on its card, and the page hears of it", async () => {
  const { folder, workspace, files, start, proposes, dueNow } = await chosen();
  const application = await start();
  await proposes(application);
  let changes = 0;
  const next = turnsWith({
    workspace,
    folder,
    changed: () => (changes += 1),
    sendsAsIs: sendsAsIs(files, () => Promise.reject(new Error("No printer page"))),
  });
  await assert.rejects(goOn(next, application, LINK), /No printer page/);
  assert.equal(changes, 1);
  // Its card is there to approve, which prints it once more.
  const events = (await workspace(runsOf(application))).flatMap((run) => run.events);
  const card = await tailoredView(files, application, events);
  assert.ok(card !== null && "revision" in card);
  assert.equal(await dueNow(application), "none");
});

void test("a CV the agent is to adjust goes to its turn", async () => {
  const adjusted = await chosen({ adjust: true });
  const first = await adjusted.start();
  await adjusted.proposes(first);
  assert.equal(await adjusted.sends(first), undefined);
  assert.equal(await adjusted.dueNow(first), "tailor");
});

void test("the fit turn hears of the gap the list named, and the pack follows the CV by itself", async () => {
  const { folder, workspace, start, proposes, sends } = await chosen();
  const application = await start();
  const told: [string, string][] = [];
  const hears = async (how: string, scope: AnyScope) => {
    assert.ok("turn" in scope, "No search is due");
    const { turn } = scope;
    const { task } = typeof turn === "function" ? await turn(new AbortController().signal) : turn;
    told.push([how, task]);
  };
  const next = turnsWith({
    workspace,
    folder,
    runTurn: async (scope) => {
      await hears("pressed", scope);
      await proposes(application);
      return true;
    },
    runIfIdle: async (scope) => {
      await hears("by itself", scope);
      return false;
    },
    sendsAsIs: sends,
  });
  await goOn(next, application, LINK);
  assert.deepEqual(
    told.map(([how]) => how),
    ["pressed", "by itself"],
  );
  assert.match(told[0]?.[1] ?? "", /"picked":\{"gap":"No Rust"\}/);
  assert.doesNotMatch(told[1]?.[1] ?? "", /"picked"/);
});

void test("the turn after a CV that goes as it is starts the way the person's press did", async () => {
  const { folder, workspace, start, proposes, sends } = await chosen();
  const application = await start();
  await proposes(application);
  const ran: number[] = [];
  const runTurn: NextTurns["runTurn"] = async (scope) => {
    if ("application" in scope) ran.push(scope.application);
    return false;
  };
  await goOn(turnsWith({ workspace, folder, runTurn, sendsAsIs: sends }), application, LINK);
  assert.deepEqual(ran, [application]);
});

void test("two starts at once send the CV once, and the later one leaves it to the first", async () => {
  const { start, proposes, sends, kindsOf } = await chosen();
  const application = await start();
  await proposes(application);
  const sent = await Promise.all([sends(application), sends(application)]);
  assert.deepEqual(sent, ["approved", "waits"]);
  const approved = (await kindsOf(application)).filter((kind) => kind === "tailorApproved");
  assert.equal(approved.length, 1);
});
