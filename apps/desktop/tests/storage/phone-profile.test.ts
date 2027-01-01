// The person's profile on a phone (ARCHITECTURE §8): what it hears, and what it changes. Nothing is
// saved over a change the phone has not shown. The calls run over a real socket and in a real
// workspace. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { join } from "node:path";
import { keepOriginal, withOriginals } from "@applycalm/core/cv-originals";
import { addCv, updateCv } from "@applycalm/core/cvs";
import type { CallName } from "@applycalm/core/phone-link/messages";
import {
  addEntry,
  type Entry,
  listEntries,
  loadProfile,
  saveProfile,
} from "@applycalm/core/profile";
import { Effect, type Schema } from "effect";
import { SqlClient } from "effect/sql";
import { phoneAsker, THE_PAGE } from "../../src/main/asker.ts";
import { readMarked } from "../../src/main/profile-changes.ts";
import {
  removeRow,
  saveContact,
  saveEntry,
  saveJob,
  savePreferences,
} from "../../src/main/profile-store.ts";
import { PROFILE, withPhoneAndProfile } from "./phone-profile-setup.ts";

const CONTACT = {
  name: "Rana Example",
  headline: "Cartographer",
  email: "rana@example.com",
  phone: "",
  place: "Leeds",
  notice: "One month",
  links: ["example.com/rana"],
  rightToWork: ["UK: yes"],
  languages: ["Arabic, native", "English, fluent"],
};
const FILE = new TextEncoder().encode("%PDF-1.7 a made-up CV");
/** A save that ended the use of no file of the person's own. */
const SAVED = { stopped: [] };
const WISHES = { roles: ["Cartographer"], places: ["Leeds"], remote: true };

void test("the phone's profile has the facts, names and years, and no line of a job or an entry", () =>
  withPhoneAndProfile(async ({ whole, job, entry, other, study, certification }) => {
    const { marks, ...rest } = await whole();
    assert.match(`${marks.contact} ${marks.preferences}`, /^[0-9a-f]{64} [0-9a-f]{64}$/);
    const { phone: _none, ...given } = CONTACT;
    assert.deepEqual(rest, {
      contact: given,
      preferences: {
        roles: ["Cartographer"],
        places: [],
        remote: false,
        salary: { low: 30_000, currency: "GBP", per: "year" },
      },
      jobs: [
        {
          id: job,
          company: "Sample Geo",
          role: "Cartographer",
          from: 2021,
          work: true,
          entries: [{ id: entry, name: "Night map" }],
        },
      ],
      others: [{ id: other, name: "Trail map", company: "Hill Club" }],
      studies: [{ id: study, what: "BSc Geography", where: "Northgate College", from: 2021 }],
      certifications: [{ id: certification, name: "Chartered", issuer: "Map Board", year: 2020 }],
    });
  }));

void test("a row holds its own lines, and names what goes with it and the CVs that lose it", () =>
  withPhoneAndProfile(async ({ row, value, job, entry, other, study, certification, ...cvs }) => {
    const [maps, teaching] = [
      { id: cvs.maps, name: "Maps" },
      { id: cvs.teaching, name: "Teaching" },
    ];
    const held = await row("job", job);
    assert.deepEqual(
      [held.text, held.skills, held.entries, held.removal.cvs],
      [
        "Drew train routes.\nChecked them.",
        ["QGIS", "SQL"],
        [{ id: entry, name: "Night map" }],
        [maps],
      ],
    );
    const under = await row("entry", entry);
    assert.deepEqual(
      [under.text, under.skills, under.useInCvs, under.job, under.company, under.removal.cvs],
      ["Drew it.", ["Ink"], true, { id: job, role: "Cartographer" }, "Sample Geo", [maps]],
    );
    const alone = await row("entry", other);
    assert.deepEqual([alone.job, alone.company, alone.removal.cvs], [null, "Hill Club", []]);
    assert.deepEqual((await row("study", study)).removal.cvs, [teaching]);
    assert.equal((await row("certification", certification)).year, 2020);
    assert.equal(await value("profileRow", "99"), null);
  }));

void test("each form changes its part, and a second save needs the new mark", () =>
  withPhoneAndProfile(async (made) => {
    const { whole, value, row, now, job, entry, study, certification, workspace } = made;
    const { marks } = await whole();
    const moved = { ...CONTACT, place: "York", mark: marks.contact };
    assert.deepEqual(await value("saveContact", moved), SAVED);
    assert.equal(await value("saveContact", { ...moved, place: "Hull" }), "changedSince");
    // The preferences are another part of the same row in the file, so their mark still holds.
    assert.deepEqual(await value("savePreferences", { ...WISHES, mark: marks.preferences }), SAVED);
    assert.equal((await workspace(loadProfile))?.preferences["someOther"], "kept as it is");

    const held = await row("job", job);
    const next = { jobId: job, company: "Sample Maps", role: "Lead", from: "2020", to: "2024" };
    assert.deepEqual(await value("saveJob", { ...next, mark: held.mark }), SAVED);
    const work = { jobId: job, text: "Led the team.", skills: ["Leading"] };
    assert.equal(await value("saveJobWork", { ...work, mark: held.mark }), "changedSince");
    const { mark } = await row("job", job);
    assert.deepEqual(await value("saveJobWork", { ...work, mark }), SAVED);

    const line = await row("entry", entry);
    const text = { jobId: job, entryId: entry, name: "Day map", text: "One\nTwo", skills: [] };
    assert.deepEqual(await value("saveEntry", { ...text, useInCvs: true, mark: line.mark }), SAVED);
    const learned = { studyId: study, what: "MSc", where: "Northgate", from: null, to: "2019" };
    const studied = (await row("study", study)).mark;
    assert.deepEqual(await value("saveStudy", { ...learned, mark: studied }), SAVED);
    const passed = { certificationId: certification, name: "Fellow", issuer: "", year: null };
    const certified = (await row("certification", certification)).mark;
    assert.deepEqual(await value("saveCertification", { ...passed, mark: certified }), SAVED);

    const after = await now();
    assert.deepEqual([after.contact?.place, after.preferences], ["York", WISHES]);
    const [first] = after.jobs;
    assert.deepEqual(
      [first?.company, first?.role, first?.from, first?.to, first?.work?.text],
      ["Sample Maps", "Lead", 2020, 2024, "Led the team."],
    );
    assert.deepEqual([first?.entries[0]?.name, first?.entries[0]?.text], ["Day map", "One\nTwo"]);
    assert.deepEqual([after.studies[0]?.what, after.studies[0]?.from], ["MSc", undefined]);
    assert.deepEqual(
      [after.certifications[0]?.name, after.certifications[0]?.year],
      ["Fellow", undefined],
    );
  }));

void test("a new name from a phone leaves the months of a job, a study and a certification", () =>
  withPhoneAndProfile(async ({ workspace, value, row }) => {
    const blank = { bullets: [], skills: [], useInCvs: true, roleId: null };
    const dates = { startDate: "2015-09", endDate: "2017-06" };
    const add = async (type: Entry["type"]) => {
      const entry = { ...blank, ...dates, type, org: "Hill Club", title: "Guide" };
      return String(await workspace(addEntry(entry)));
    };
    const [jobId, studyId] = [await add("role"), await add("education")];
    const certificationId = await add("certification");
    const years = { from: "2015", to: "2017" };
    const job = { jobId, company: "Hill Club", role: "Lead guide", ...years };
    const study = { studyId, what: "Lead guide", where: "Hill Club", ...years };
    const passed = { certificationId, name: "Lead guide", issuer: "Hill Club", year: "2017" };
    const { mark } = await row("job", jobId);
    assert.deepEqual(await value("saveJob", { ...job, mark }), SAVED);
    const learned = (await row("study", studyId)).mark;
    assert.deepEqual(await value("saveStudy", { ...study, mark: learned }), SAVED);
    const certified = (await row("certification", certificationId)).mark;
    assert.deepEqual(await value("saveCertification", { ...passed, mark: certified }), SAVED);
    const renamed = (await workspace(listEntries)).filter(({ title }) => title === "Lead guide");
    assert.deepEqual(
      renamed.map(({ startDate, endDate }) => ({ startDate, endDate })),
      [dates, dates, dates],
    );
  }));

void test("a phone adds a job, an entry, a study and a certification, which need no mark", () =>
  withPhoneAndProfile(async ({ value, now, job }) => {
    const added = { jobId: null, company: "Hill Club", role: "Guide", from: "2015", to: "2017" };
    assert.deepEqual(await value("saveJob", added), SAVED);
    const entry = { jobId: job, entryId: null, name: "Bus map", text: "Drew it.", skills: ["Ink"] };
    assert.deepEqual(await value("saveEntry", { ...entry, useInCvs: false }), SAVED);
    const study = { studyId: null, what: "Diploma", where: "Hill School", from: "2012", to: null };
    assert.deepEqual(await value("saveStudy", study), SAVED);
    const passed = { certificationId: null, name: "First aid", issuer: "", year: "2022" };
    assert.deepEqual(await value("saveCertification", passed), SAVED);
    const { jobs, studies, certifications } = await now();
    assert.deepEqual(
      jobs.map(({ role }) => role),
      ["Cartographer", "Guide"],
    );
    assert.deepEqual(
      jobs[0]?.entries.map(({ name }) => name),
      ["Night map", "Bus map"],
    );
    assert.ok(studies.some(({ what }) => what === "Diploma"));
    assert.ok(certifications.some(({ name }) => name === "First aid"));
    assert.equal(await value("saveEntry", { ...entry, jobId: "99", useInCvs: true }), "gone");
  }));

void test("nothing is saved over a change on the computer that the phone has not shown", () =>
  withPhoneAndProfile(async ({ whole, row, value, now, job, entry, workspace }) => {
    const { marks } = await whole();
    const held = await row("job", job);
    const line = await row("entry", entry);
    await workspace(saveContact({ ...CONTACT, email: "rana@example.org" }));
    await workspace(savePreferences({ ...WISHES, remote: false }));
    const there = { jobId: job, company: "Sample Geo", role: "Map maker", from: "2021", to: null };
    await workspace(saveJob(there));
    const text = { jobId: job, entryId: entry, name: "Night map", skills: ["Ink"], useInCvs: true };
    await workspace(saveEntry({ ...text, text: "Drew all of it." }));
    const late: readonly (readonly [CallName, Schema.Json])[] = [
      ["saveContact", { ...CONTACT, mark: marks.contact }],
      ["savePreferences", { ...WISHES, mark: marks.preferences }],
      ["saveJob", { ...there, role: "Lead", mark: held.mark }],
      ["saveEntry", { ...text, text: "Late.", mark: line.mark }],
      ["removeFromProfile", { id: job, mark: held.removal.mark }],
      ["removeFromProfile", { id: entry, mark: line.removal.mark }],
    ];
    for (const [name, input] of late) assert.equal(await value(name, input), "changedSince", name);
    const after = await now();
    assert.equal(after.contact?.email, "rana@example.org");
    assert.equal(after.preferences?.remote, false);
    assert.equal(after.jobs[0]?.role, "Map maker");
    assert.equal(after.jobs[0]?.entries[0]?.text, "Drew all of it.");
  }));

void test("a removal takes a job's entries and leaves the CVs without them", () =>
  withPhoneAndProfile(async ({ row, value, now, job, maps, shownBy, removals }) => {
    const { removal } = await row("job", job);
    assert.deepEqual(await value("removeFromProfile", { id: job, mark: removal.mark }), SAVED);
    assert.deepEqual([(await now()).jobs, await shownBy(maps)], [[], []]);
    // What the removal left in messages put aside is marked, as after one on the computer.
    assert.deepEqual(removals, ["removed"]);
    assert.equal(await value("removeFromProfile", { id: job, mark: removal.mark }), "gone");
    assert.equal(await value("profileRow", job), null);
    const late = { jobId: job, text: "", skills: [], mark: removal.mark };
    assert.equal(await value("saveJobWork", late), "gone");
    assert.deepEqual(removals, ["removed"]);
  }));

void test("a removal covers all that its question names: the entries under a job and the CVs", () =>
  withPhoneAndProfile(async ({ row, value, job, entry, study, workspace }) => {
    const cv = { language: "en", title: "", summary: "", template: "modern", skillOrder: [] };
    const guide = { jobId: job, entryId: null, name: "Bus map", text: "", skills: [] };
    let added = 0;
    const changes = [
      () => workspace(saveEntry({ ...guide, useInCvs: true })),
      async () => {
        added = await workspace(addCv({ ...cv, name: "Trains", entryIds: [Number(entry)] }));
      },
      () => workspace(updateCv(added, { ...cv, name: "Buses", entryIds: [Number(entry)] })),
    ];
    for (const change of changes) {
      const { mark, removal } = await row("job", job);
      await change();
      const input = { id: job, mark: removal.mark };
      assert.equal(await value("removeFromProfile", input), "changedSince");
      // The job itself is as it was, so its form can still be saved.
      assert.equal((await row("job", job)).mark, mark);
    }
    const { removal } = await row("study", study);
    assert.deepEqual(await value("removeFromProfile", { id: study, mark: removal.mark }), SAVED);
  }));

void test("an entry leaves the CVs only when the phone named each of them", () =>
  withPhoneAndProfile(async ({ row, value, whole, job, entry, maps, shownBy }) => {
    const { mark } = await row("entry", entry);
    const kept = { jobId: job, entryId: entry, name: "Night map", text: "Drew it.", skills: [] };
    const out = { ...kept, useInCvs: false, mark };
    assert.equal(await value("saveEntry", out), "changedSince");
    assert.equal(
      await value("saveEntry", { ...out, losing: [{ id: "99", name: "Maps" }] }),
      "changedSince",
    );
    // The question named the CV as it was called before.
    const before = [{ id: maps, name: "Trains" }];
    assert.equal(await value("saveEntry", { ...out, losing: before }), "changedSince");
    assert.deepEqual(await shownBy(maps), [job, entry]);
    assert.deepEqual(
      await value("saveEntry", { ...out, losing: [{ id: maps, name: "Maps" }] }),
      SAVED,
    );
    assert.deepEqual(await shownBy(maps), [job]);
    const [first] = (await whole()).jobs;
    assert.deepEqual(first?.entries, [{ id: entry, name: "Night map", keptOut: true }]);
  }));

void test("a save names the CVs whose own file it kept from employers", () =>
  withPhoneAndProfile(async ({ whole, row, value, workspace, data, study, maps, teaching }) => {
    const folder = join(data, "workspace");
    for (const cv of [maps, teaching]) {
      const file = { name: "Rana.pdf", kind: "pdf", bytes: FILE, hasText: true } as const;
      await workspace(withOriginals(folder, keepOriginal(folder, Number(cv), file)));
    }
    const { marks } = await whole();
    const wishes = { ...WISHES, mark: marks.preferences };
    // No CV prints what the person looks for.
    assert.deepEqual(await value("savePreferences", wishes), SAVED);
    const { mark } = await row("study", study);
    const learned = { studyId: study, what: "MSc", where: "Northgate", from: null, to: null };
    const one = { id: teaching, name: "Teaching" };
    assert.deepEqual(await value("saveStudy", { ...learned, mark }), { stopped: [one] });
    const moved = { ...CONTACT, place: "York", mark: marks.contact };
    // Teaching sends ApplyCalm's PDF already.
    assert.deepEqual(await value("saveContact", moved), { stopped: [{ id: maps, name: "Maps" }] });
  }));

void test("the computer's own page names marks too, of its parts, its rows and their removals", () =>
  withPhoneAndProfile(async ({ workspace, whole, row, served, job, entry, study }) => {
    const { marks, contact } = await workspace(readMarked);
    assert.equal(contact?.name, "Rana Example");
    const phone = (await whole()).marks;
    assert.deepEqual([marks.contact, marks.preferences], [phone.contact, phone.preferences]);
    for (const [kind, id] of [
      ["job", job],
      ["entry", entry],
      ["study", study],
    ] as const) {
      const { mark, removal } = await row(kind, id);
      assert.deepEqual(marks.rows[id], { row: mark, removal: removal.mark });
    }
    const late = { ...CONTACT, place: "Hull", mark: marks.contact };
    assert.deepEqual(await served.contact({ ...late, place: "York" }, THE_PAGE), SAVED);
    assert.equal(await served.contact(late, THE_PAGE), "changedSince");
  }));

void test("the set-up's facts are saved over no change the step has not shown", () =>
  withPhoneAndProfile(async ({ workspace, served, now }) => {
    const { marks } = await workspace(readMarked);
    const preferences = { roles: ["Cartographer"], places: [], remote: false };
    const facts = { place: "York", notice: "", rightToWork: [], languages: [], preferences };
    await workspace(saveContact({ ...CONTACT, place: "Hull" }));
    assert.equal(await served.setup({ ...facts, mark: marks.setup }, THE_PAGE), "changedSince");
    assert.equal((await now()).contact?.place, "Hull");
    const shown = (await workspace(readMarked)).marks;
    await served.preferences({ ...WISHES, mark: shown.preferences }, THE_PAGE);
    assert.equal(await served.setup({ ...facts, mark: shown.setup }, THE_PAGE), "changedSince");
    const mark = (await workspace(readMarked)).marks.setup;
    assert.deepEqual(await served.setup({ ...facts, mark }, THE_PAGE), SAVED);
    assert.equal((await now()).contact?.place, "York");
    assert.deepEqual((await now()).preferences, preferences);
  }));

void test("a person with no profile yet starts it on the phone", () =>
  withPhoneAndProfile(async ({ workspace, whole, value, now }) => {
    await workspace(
      Effect.flatMap(SqlClient.SqlClient, (sql) => sql`DELETE FROM candidate_profile`),
    );
    const { contact, preferences, marks } = await whole();
    assert.deepEqual([contact, preferences], [undefined, undefined]);
    // The preferences stand in the row that the contact facts start.
    assert.equal(await value("savePreferences", { ...WISHES, mark: marks.preferences }), "gone");
    assert.deepEqual(await value("saveContact", { ...CONTACT, mark: marks.contact }), SAVED);
    assert.equal((await now()).contact?.name, "Rana Example");
    assert.equal(await value("saveContact", { ...CONTACT, mark: marks.contact }), "changedSince");
    assert.deepEqual(await value("savePreferences", { ...WISHES, mark: marks.preferences }), SAVED);
  }));

void test("a call with no mark, or with input past the forms' limits, changes nothing", () =>
  withPhoneAndProfile(async ({ call, whole, row, now, job, entry, study, certification }) => {
    const before = await now();
    const { marks } = await whole();
    const { mark } = await row("job", job);
    const held = { jobId: job, company: "Sample Geo", role: "Lead", from: null, to: null };
    const line = { jobId: job, entryId: entry, name: "Night map", text: "", skills: [] };
    const learned = { studyId: study, what: "MSc", where: "Northgate", from: null, to: null };
    const bad: readonly (readonly [CallName, Schema.Json])[] = [
      ["saveContact", CONTACT],
      ["saveContact", { ...CONTACT, name: "", mark: marks.contact }],
      ["saveContact", { ...CONTACT, email: "a".repeat(201), mark: marks.contact }],
      ["savePreferences", WISHES],
      ["savePreferences", { ...WISHES, salary: { low: -1, currency: "GBP", per: "year" }, mark }],
      ["saveJob", held],
      ["saveJob", { ...held, from: "last year", mark }],
      ["saveJob", { ...held, jobId: null, from: null }],
      ["saveJobWork", { jobId: job, text: "Late", skills: [] }],
      ["saveEntry", { ...line, useInCvs: true }],
      ["saveEntry", { ...line, jobId: null, entryId: null, useInCvs: true }],
      ["saveStudy", learned],
      ["saveCertification", { certificationId: certification, name: "A", issuer: "", year: null }],
      ["removeFromProfile", { id: job }],
      ["removeFromProfile", { id: job, mark: "" }],
      ["profileRow", "../1"],
    ];
    for (const [name, input] of bad)
      assert.equal((await call(name, input)).done, false, JSON.stringify([name, input]));
    assert.deepEqual(await now(), before);
  }));

void test("a row that is another kind than the form's is not changed", () =>
  withPhoneAndProfile(async ({ value, row, now, study, workspace }) => {
    const { mark } = await row("study", study);
    const before = await now();
    const held = { jobId: study, company: "A", role: "B", from: null, to: null, mark };
    assert.equal(await value("saveJob", held), "gone");
    assert.deepEqual(await now(), before);
    await workspace(removeRow(study));
    const learned = { studyId: study, what: "MSc", where: "Northgate", from: null, to: null };
    assert.equal(await value("saveStudy", { ...learned, mark }), "gone");
  }));

void test("a phone the person removed meanwhile reads and changes nothing", () =>
  withPhoneAndProfile(async ({ whole, row, served, now, job, workspace }) => {
    const { marks } = await whole();
    const { mark, removal } = await row("job", job);
    const before = await now();
    const lost = phoneAsker(() => false, 1);
    await assert.rejects(served.read(undefined, lost));
    await assert.rejects(served.row(job, lost));
    await assert.rejects(served.contact({ ...CONTACT, name: "Taken", mark: marks.contact }, lost));
    await assert.rejects(served.preferences({ ...WISHES, mark: marks.preferences }, lost));
    await assert.rejects(served.work({ jobId: job, text: "Taken", skills: [], mark }, lost));
    const added = { studyId: null, what: "Taken", where: "Over", from: null, to: null };
    await assert.rejects(served.study(added, lost));
    await assert.rejects(served.remove({ id: job, mark: removal.mark }, lost));
    assert.deepEqual(await now(), before);
    await workspace(saveProfile(PROFILE));
    assert.deepEqual(await served.remove({ id: job, mark: removal.mark }, THE_PAGE), SAVED);
  }));
