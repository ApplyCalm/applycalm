// A saved CV read into its form and saved from it, on the workspace's own file.
import assert from "node:assert/strict";
import { test } from "node:test";
import { addApplication, recordJob } from "@applycalm/core/applications";
import { addCv, CvNotFound, EntryKeptOut, listCvs } from "@applycalm/core/cvs";
import { chooseCv, proposeCv } from "@applycalm/core/fit";
import { changeEntry } from "@applycalm/core/keep-out";
import { addEntry, type Entry } from "@applycalm/core/profile";
import { removeCv } from "@applycalm/core/remove-cv";
import { proposeRoute, startRun } from "@applycalm/core/runs";
import { keepTailoring } from "@applycalm/core/tailor";
import { bound } from "@applycalm/resume-engine/patches";
import { Effect, Schema } from "effect";
import { createInstance } from "i18next";
import en from "../../locales/en/app.json" with { type: "json" };
import { toApprove } from "../../src/main/cv-approval.ts";
import { listCvRows } from "../../src/main/cvs-view.ts";
import { cvToEdit, saveCvEdit, saveCvForm, saveCvTemplate } from "../../src/main/cv-edit.ts";
import { openWorkspace } from "../../src/main/workspace.ts";
import { IMPORT_ENTRIES_MAX } from "@applycalm/core/import-review";
import { CV_ENTRIES_MAX } from "../../src/shared/cv-sheet.ts";
import {
  type CvEditInput,
  CvEditInputSchema,
  parseCvRows,
  parseCvToEdit,
} from "../../src/shared/cvs.ts";
import { testFolder } from "./folder.ts";

// Made-up data only (AGENTS.md, rule 8).
const ROLE: Entry = {
  type: "role",
  org: "Sample Geo",
  title: "Cartographer",
  startDate: "2021",
  endDate: null,
  bullets: ["Drew train routes."],
  skills: ["QGIS", "SQL"],
  useInCvs: true,
  roleId: null,
};
const STUDY: Entry = { ...ROLE, type: "education", title: "BSc Geography", skills: ["Statistics"] };
const NIGHTS: Entry = { ...ROLE, title: "Night courier", skills: ["Driving"], useInCvs: false };
const CV = {
  name: "Maps",
  language: "en",
  title: "Cartographer",
  summary: "Draws maps.",
  template: "clean-classic",
};

/** What the form sends, as the main process takes it. */
const parseEdit = Schema.decodeUnknownSync(CvEditInputSchema);

const messages = createInstance();
await messages.init({ resources: { en: { app: en } }, lng: "en", defaultNS: "app" });

/** A workspace with a CV of the job alone, and what its form reads once `change` is saved over it. */
async function withCv() {
  const folder = testFolder("cv-edit");
  const workspace = openWorkspace(folder);
  const add = Effect.all([addEntry(ROLE), addEntry(STUDY), addEntry(NIGHTS)]);
  const [role, study, nights] = await workspace(add);
  const cv = await workspace(addCv({ ...CV, entryIds: [role] }));
  const open = (id: number) => workspace(cvToEdit(String(id), messages));
  const { choices: _choices, printable: _printable, ...form } = (await open(cv)) ?? assert.fail();
  /** Saves over the CV as it is now, unless `change` names another mark. */
  const save = async (change: Partial<CvEditInput>) => {
    const { mark } = (await open(cv)) ?? assert.fail();
    return workspace(saveCvEdit({ ...form, mark, ...change }));
  };
  return {
    folder,
    workspace,
    cv,
    role: String(role),
    study: String(study),
    nights: String(nights),
    open,
    save,
  };
}

void test("a CV's form holds what the CV says, and every entry a CV may show", async () => {
  const { folder, workspace, cv, role, study, open } = await withCv();
  const { printable, mark, ...form } = (await open(cv)) ?? assert.fail();
  assert.match(mark, /^[0-9a-f]{64}$/);
  assert.deepEqual(form, {
    id: String(cv),
    name: "Maps",
    language: "en",
    title: "Cartographer",
    summary: "Draws maps.",
    entries: [role],
    skillOrder: [],
    template: "clean-classic",
    choices: [
      { id: role, name: "Cartographer", org: "Sample Geo", skills: ["QGIS", "SQL"] },
      { id: study, name: "BSc Geography", org: "Sample Geo", skills: ["Statistics"] },
    ],
  });
  // The form's templates show the CV as the CVs page prints it.
  assert.deepEqual(printable, (await workspace(listCvRows(messages, folder)))[0]?.printable);
  assert.equal(await open(cv + 1), null);
});

void test("a save changes the CV's words, language, entries and the order of its skills", async () => {
  const { workspace, cv, role, study, save } = await withCv();
  await save({
    name: " Teaching ",
    language: "ar",
    title: "Teacher",
    summary: "Teaches maps.",
    entries: [study, role],
    skillOrder: ["SQL", "Statistics", "QGIS"],
    template: "modern",
  });
  const [saved] = await workspace(listCvs);
  assert.deepEqual(
    { ...saved, updatedAt: "" },
    {
      id: cv,
      name: "Teaching",
      language: "ar",
      title: "Teacher",
      summary: "Teaches maps.",
      entryIds: [Number(study), Number(role)],
      skillOrder: ["SQL", "Statistics", "QGIS"],
      template: "modern",
      lastUsedAt: null,
      updatedAt: "",
    },
  );
});

void test("a language saved by its name opens as its code, and a save leaves the word until the person picks another", async () => {
  const { workspace, cv, save, open } = await withCv();
  const kept = async () => (await workspace(listCvs))[0]?.language;
  await save({ language: "Arabic" });
  assert.equal((await open(cv))?.language, "ar");
  await save({ language: "ar", name: "Maps again" });
  assert.equal(await kept(), "Arabic");
  await save({ language: "de" });
  assert.equal(await kept(), "de");
});

void test("skills left in their entries' order go on following the entries", async () => {
  const { workspace, role, study, save } = await withCv();
  await save({ entries: [study, role], skillOrder: ["SQL", "QGIS", "Statistics"] });
  assert.deepEqual((await workspace(listCvs))[0]?.skillOrder, ["SQL", "QGIS", "Statistics"]);
  await save({ entries: [study, role], skillOrder: ["Statistics", "QGIS", "SQL"] });
  assert.deepEqual((await workspace(listCvs))[0]?.skillOrder, []);
});

void test("a skill none of the CV's entries names is not kept", async () => {
  const { workspace, save } = await withCv();
  await save({ skillOrder: ["Welding", "SQL", "QGIS"] });
  assert.deepEqual((await workspace(listCvs))[0]?.skillOrder, ["SQL", "QGIS"]);
});

void test("a skill an entry gained while the form was open is not kept in the order, and prints after it", async () => {
  const { workspace, cv, role, open, save } = await withCv();
  const many = Array.from({ length: 1000 }, (_, at) => `Skill ${String(at)}`);
  await workspace(changeEntry(Number(role), { ...ROLE, skills: [...many, "Welding"] }, []));
  const order = many.toReversed();
  await save({ skillOrder: order });
  assert.deepEqual((await workspace(listCvs))[0]?.skillOrder, order);
  // The page refuses a form with a longer order, so the CV would never open again.
  const form = parseCvToEdit(await open(cv));
  assert.equal(form?.skillOrder.length, 1000);
  assert.deepEqual(form?.printable.skills, [...order, "Welding"]);
});

void test("a form opened before the CV changed elsewhere saves nothing over it", async () => {
  const { workspace, cv, role, open, save } = await withCv();
  const { mark } = (await open(cv)) ?? assert.fail();
  assert.equal(await save({ title: "Teacher" }), "done");
  assert.equal(await save({ title: "Late", mark }), "changedSince");
  assert.equal((await workspace(listCvs))[0]?.title, "Teacher");
  // The words of an entry it shows are part of what the person read, too.
  const read = (await open(cv)) ?? assert.fail();
  await workspace(changeEntry(Number(role), { ...ROLE, bullets: ["Drew bus routes."] }, []));
  assert.equal(await save({ title: "Late", mark: read.mark }), "changedSince");
  assert.equal(await save({ title: "Late" }), "done");
});

void test("the form hears that its CV was removed elsewhere", async () => {
  const { workspace, cv, open } = await withCv();
  const { choices: _choices, printable: _printable, ...form } = (await open(cv)) ?? assert.fail();
  await workspace(removeCv(cv));
  assert.equal(await workspace(saveCvForm({ ...form, title: "Late" })), "gone");
});

void test("a save of an entry kept out of CVs, or of a CV that is gone, changes nothing", async () => {
  const { workspace, cv, role, nights, save } = await withCv();
  const before = await workspace(listCvs);
  await assert.rejects(save({ name: "Nights", entries: [role, nights] }), EntryKeptOut);
  await assert.rejects(save({ id: String(cv + 1), name: "Gone" }), CvNotFound);
  assert.deepEqual(await workspace(listCvs), before);
});

void test("a template chosen on the CV's page changes that CV's template and nothing else", async () => {
  const { workspace, cv, role, study, save } = await withCv();
  await save({ entries: [role, study], skillOrder: ["SQL", "Statistics", "QGIS"] });
  const other = await workspace(addCv({ ...CV, name: "Teaching", entryIds: [Number(study)] }));
  const cvs = async () =>
    Object.fromEntries(
      (await workspace(listCvs)).map(({ updatedAt: _updated, ...rest }) => [rest.id, rest]),
    );
  const before = await cvs();
  await workspace(saveCvTemplate({ id: String(cv), template: "compact" }));
  assert.deepEqual(await cvs(), { ...before, [cv]: { ...before[cv], template: "compact" } });
  const gone = saveCvTemplate({ id: String(other + 1), template: "compact" });
  await assert.rejects(workspace(gone), CvNotFound);
});

void test("a CV whose template the app does not have opens and saves as Classic", async () => {
  const { workspace, role, open } = await withCv();
  const cv = { ...CV, template: "from-a-newer-build", entryIds: [Number(role)] };
  const id = await workspace(addCv(cv));
  const { choices: _choices, printable: _printable, ...form } = (await open(id)) ?? assert.fail();
  assert.equal(form.template, "clean-classic");
  assert.equal(await workspace(saveCvForm(form)), "done");
  const saved = (await workspace(listCvs)).find((one) => one.id === id);
  assert.equal(saved?.template, "clean-classic");
});

/** An application whose agent proposed a new summary and a new order of skills for CV `cv`. */
const proposedFor = (folder: string, cv: number, role: number) =>
  Effect.gen(function* () {
    const sourceUrl = "https://jobs.example.com/maps";
    const none = { company: null, roleTitle: null, location: null };
    const application = yield* addApplication({ ...none, sourceUrl, status: "in_progress" });
    const job = { company: "Sample Maps", role: "Cartographer", description: "Draw maps." };
    yield* recordJob(folder, application, { ...job, language: "en" });
    const run = yield* startRun(application, "codex");
    yield* proposeRoute(run, { kind: "board_only", evidence: "Only on the board." });
    yield* proposeCv(run, { cv, reasons: ["Maps"], fit: { strengths: [], gaps: [] } });
    yield* chooseCv(application, cv, "en");
    const read = { summary: CV.summary, skills: ["QGIS", "SQL", "Statistics"], entries: [] };
    const patches = bound(read, [
      { kind: "replace_summary", text: "Draws city maps.", cites: [role] },
      { kind: "reorder_skills", skills: ["SQL", "QGIS", "Statistics"], cites: [role] },
    ]);
    yield* keepTailoring(run, patches);
    return application;
  });

// A CV built with the agent takes a whole import from a page, and another from the person's answers.
void test("a CV opens again with all that a page and then answers gave it", async () => {
  const folder = testFolder("cv-edit-many");
  const workspace = openWorkspace(folder);
  assert.ok(CV_ENTRIES_MAX >= 2 * IMPORT_ENTRIES_MAX);
  const plans = Array.from({ length: IMPORT_ENTRIES_MAX + 1 }, (_, at) => ({
    ...ROLE,
    type: "project" as const,
    title: `Map ${String(at)}`,
  }));
  const entryIds = await workspace(Effect.forEach(plans, addEntry));
  const cv = await workspace(addCv({ ...CV, entryIds }));
  const form = parseCvToEdit(await workspace(cvToEdit(String(cv), messages)));
  assert.equal(form?.entries.length, entryIds.length);
  assert.equal((await workspace(listCvRows(messages, folder))).length, 1);
});

// An entry holds up to 50 skills, and a CV prints those of all its entries.
void test("a CV with every skill its entries may name keeps an order of them, and opens again", async () => {
  const folder = testFolder("cv-edit-skills");
  const workspace = openWorkspace(folder);
  const entries = Array.from({ length: 201 }, (_, at) => ({
    ...ROLE,
    type: "project" as const,
    title: `Map ${String(at)}`,
    skills: Array.from({ length: 50 }, (_skill, nth) => `Tool ${String(at * 50 + nth)}`),
  }));
  const entryIds = await workspace(Effect.forEach(entries, addEntry));
  const cv = await workspace(addCv({ ...CV, entryIds }));
  const opened = parseCvToEdit(await workspace(cvToEdit(String(cv), messages)));
  assert.ok(opened, "the CV opens");
  const { choices: _choices, printable, ...form } = opened;
  assert.equal(printable.skills.length, 201 * 50);
  const skillOrder = printable.skills.toReversed();
  await workspace(saveCvEdit(parseEdit({ ...form, skillOrder })));
  const again = parseCvToEdit(await workspace(cvToEdit(String(cv), messages)));
  assert.deepEqual(again?.printable.skills, skillOrder);
  assert.equal(parseCvRows(await workspace(listCvRows(messages, folder)))?.length, 1);
});

void test("a summary and an order of skills the person saves stand over the changes that wait on them", async () => {
  const { folder, workspace, cv, role, study, save } = await withCv();
  const entries = [role, study];
  await save({ entries });
  const application = await workspace(proposedFor(folder, cv, Number(role)));
  const waiting = async () => {
    const { card } = await workspace(toApprove(application, [], messages));
    return card.sections.flatMap(({ lines }) => lines.flatMap(({ change }) => change?.index ?? []));
  };
  assert.deepEqual(await waiting(), [0, 1]);
  const summary = "Drew maps for four years.";
  await save({ entries, summary });
  assert.deepEqual(await waiting(), [1]);
  await save({ entries, summary, skillOrder: ["Statistics", "QGIS", "SQL"] });
  assert.deepEqual(await waiting(), []);
});
