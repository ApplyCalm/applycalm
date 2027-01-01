// The person's own CVs on a phone (ARCHITECTURE §8): what it hears of them, and what it changes.
// Nothing is saved over a change the phone has not shown. The calls run over a real socket and in a
// real workspace, and the print and the drawing, which need windows, answer with what they were
// given. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, rmSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { addApplication, recordJob } from "@applycalm/core/applications";
import { listOriginals } from "@applycalm/core/cv-originals";
import { chooseCv, proposeCv } from "@applycalm/core/fit";
import { changeEntry } from "@applycalm/core/keep-out";
import { LISTED_AT_ONCE } from "@applycalm/core/phone-link/applications";
import type { CallName } from "@applycalm/core/phone-link/messages";
import { saveProfile } from "@applycalm/core/profile";
import { proposeRoute, startRun } from "@applycalm/core/runs";
import { Effect, type Schema } from "effect";
import { SqlClient } from "effect/sql";
import { phoneAsker, Refused, THE_PAGE } from "../../src/main/asker.ts";
import {
  DRAWN,
  OWN,
  PROFILE,
  readList,
  readPicture,
  ROLE,
  withPhoneAndCv,
} from "./phone-cvs-setup.ts";

const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

void test("the phone's list of CVs names each one and holds nothing of its text", () =>
  withPhoneAndCv(async ({ value, cv, gives, workspace, role }) => {
    const row = { id: cv, name: "Maps", language: "en", title: "Cartographer", lastUsedAt: null };
    assert.deepEqual(readList(await value("listCvs")), { cvs: [row] });
    await gives();
    assert.deepEqual(readList(await value("listCvs")), { cvs: [{ ...row, sendsOwn: true }] });
    await workspace(changeEntry(role, { ...ROLE, title: "Map maker" }, []));
    assert.deepEqual(readList(await value("listCvs")), { cvs: [row] });
  }));

void test("a phone opens a CV with the entries it can show, the person's file and what used it", () =>
  withPhoneAndCv(async ({ opened, value, cv, gives, workspace, folder, role, courier }) => {
    await gives("docx");
    const sourceUrl = "https://orchard-lane.example/jobs/1";
    const job = { company: "Orchard Lane", roleTitle: "Shop manager", location: null, sourceUrl };
    const application = await workspace(addApplication({ ...job, status: "in_progress" }));
    const other = { ...job, sourceUrl: "https://orchard-lane.example/jobs/2" };
    await workspace(addApplication({ ...other, status: "in_progress" }));
    const posting = { description: "Runs the shop.", language: "en" };
    const recorded = { company: job.company, role: job.roleTitle, ...posting };
    await workspace(recordJob(folder, application, recorded));
    const run = await workspace(startRun(application, "codex"));
    await workspace(proposeRoute(run, { kind: "board_only", evidence: "Only on the board." }));
    const fit = { strengths: ["Maps"], gaps: [] };
    await workspace(proposeCv(run, { cv: Number(cv), reasons: ["It fits"], fit }));
    await workspace(chooseCv(application, Number(cv), "en"));
    const { read } = await opened(cv);
    const { mark, usedBy, ...rest } = read;
    const digest = createHash("sha256").update(OWN).digest("hex");
    assert.match(mark, /^[0-9a-f]{64}$/);
    assert.deepEqual(rest, {
      id: cv,
      name: "Maps",
      language: "en",
      title: "Cartographer",
      summary: "Draws maps.",
      entries: [String(role)],
      skillOrder: [],
      template: "modern",
      choices: [
        { id: String(role), name: "Cartographer", org: "Sample Geo", skills: ["QGIS", "SQL"] },
        { id: String(courier), name: "Courier", org: "Sample Geo", skills: ["Driving"] },
      ],
      file: { name: "Rana.docx", kind: "docx", hasText: true, goes: true, digest },
    });
    assert.deepEqual(
      usedBy.applications.map(({ application: id, company, role: at }) => [id, company, at]),
      [[String(application), "Orchard Lane", "Shop manager"]],
    );
    assert.deepEqual([usedBy.total, usedBy.more], [1, false]);
    assert.equal(await value("cvToEdit", "99"), null);
  }));

void test("a file of the person's that cannot be read is named as such, and is not chosen", () =>
  withPhoneAndCv(async ({ opened, value, cv, gives, folder }) => {
    await gives();
    rmSync(join(folder, "cvs", cv), { recursive: true });
    const { read, form } = await opened(cv);
    // The CV's removal takes its record and what is left of it, so the phone has to name it.
    const { name, unread } = read.file ?? assert.fail("The file is named");
    assert.deepEqual([name, unread], ["Rana.pdf", true]);
    const { id, mark } = form;
    assert.equal(await value("chooseCvSent", { id, own: true, mark }), "changedSince");
  }));

void test("a save from the phone changes the CV, and a second one needs the new mark", () =>
  withPhoneAndCv(async ({ opened, value, cv, courier, role, saved }) => {
    const { form } = await opened(cv);
    const entries = [String(courier), String(role)];
    const next = { ...form, name: " Teaching ", title: "Teacher", entries, template: "compact" };
    assert.equal(await value("saveCv", next), "done");
    const { name, title, entryIds, template } = (await saved()) ?? assert.fail("It is there");
    assert.deepEqual(
      [name, title, entryIds, template],
      ["Teaching", "Teacher", [courier, role], "compact"],
    );
    assert.equal(await value("saveCv", { ...next, title: "Late" }), "changedSince");
    const { mark } = (await opened(cv)).form;
    assert.equal(await value("saveCv", { ...next, title: "Now", mark }), "done");
    assert.equal((await saved())?.title, "Now");
  }));

void test("nothing is saved over a change on the computer that the phone has not shown", () =>
  withPhoneAndCv(async ({ opened, value, cv, role, gives, saved, workspace, folder }) => {
    const changes = [
      () => workspace(changeEntry(role, { ...ROLE, bullets: ["Drew bus routes."] }, [])),
      () => workspace(saveProfile({ ...PROFILE, email: "rana@example.org" })),
      () => gives(),
    ];
    for (const change of changes) {
      const { form } = await opened(cv);
      await change();
      const { id, mark } = form;
      assert.equal(await value("saveCv", { ...form, title: "Over it" }), "changedSince");
      assert.equal(await value("chooseCvSent", { id, own: false, mark }), "changedSince");
      assert.equal(await value("removeCv", { id, mark }), "changedSince");
    }
    assert.equal((await saved())?.title, "Cartographer");
    assert.equal((await workspace(listOriginals(folder))).get(Number(cv))?.goes, true);
  }));

void test("a save that names an entry kept out of CVs meanwhile says that something changed", () =>
  withPhoneAndCv(async ({ opened, value, cv, role, courier, nights, saved, workspace }) => {
    const { form } = await opened(cv);
    await workspace(changeEntry(courier, { ...ROLE, title: "Courier", useInCvs: false }, []));
    for (const other of [courier, nights, 99]) {
      const entries = [String(role), String(other)];
      assert.equal(await value("saveCv", { ...form, entries }), "changedSince");
    }
    assert.deepEqual((await saved())?.entryIds, [role]);
  }));

void test("a phone chooses which file employers get", () =>
  withPhoneAndCv(async ({ opened, value, cv, gives }) => {
    await gives();
    for (const own of [false, true]) {
      const { mark } = (await opened(cv)).form;
      assert.equal(await value("chooseCvSent", { id: cv, own, mark }), "done");
      assert.equal((await opened(cv)).read.file?.goes, own);
    }
  }));

void test("a CV removed on the phone is gone with its file, and every later call says so", () =>
  withPhoneAndCv(async ({ opened, value, cv, gives, folder, faults }) => {
    await gives();
    const { form } = await opened(cv);
    const { id, mark } = form;
    assert.equal(existsSync(join(folder, "cvs", cv)), true);
    assert.equal(await value("removeCv", { id, mark }), "done");
    assert.equal(existsSync(join(folder, "cvs", cv)), false);
    assert.deepEqual(readList(await value("listCvs")), { cvs: [] });
    assert.equal(await value("saveCv", form), "gone");
    assert.equal(await value("chooseCvSent", { id, own: false, mark }), "gone");
    assert.equal(await value("removeCv", { id, mark }), "gone");
    assert.equal(await value("cvPicture", { id, own: false, page: 1 }), "gone");
    assert.deepEqual(faults, []);
  }));

void test("a call with no mark, or with input past the form's limits, changes nothing", () =>
  withPhoneAndCv(async ({ opened, call, cv, saved }) => {
    const { form } = await opened(cv);
    const { mark, ...unmarked } = form;
    const bad: readonly (readonly [CallName, Schema.Json])[] = [
      ["saveCv", { ...unmarked, title: "No mark" }],
      ["saveCv", { ...form, name: " " }],
      ["saveCv", { ...form, title: "a".repeat(201) }],
      ["saveCv", { ...form, template: "loud" }],
      ["saveCv", { ...form, entries: [form.entries[0] ?? "", form.entries[0] ?? ""] }],
      ["chooseCvSent", { id: cv, own: false }],
      ["removeCv", { id: cv }],
      ["removeCv", { id: cv, mark: "" }],
      ["cvPicture", { id: cv, own: false, page: 21 }],
      ["cvToEdit", "../1"],
    ];
    for (const [name, input] of bad)
      assert.equal((await call(name, input)).done, false, JSON.stringify([name, input]));
    assert.equal((await saved())?.title, "Cartographer");
    assert.equal((await opened(cv)).form.mark, mark);
  }));

void test("a phone sees a page of ApplyCalm's PDF, or of the person's own file as they gave it", () =>
  withPhoneAndCv(async ({ opened, value, cv, gives, printed, drawn, drawing }) => {
    const sees = async (own: boolean, page = 1) =>
      readPicture(await value("cvPicture", { id: cv, own, page }));
    const mark = async () => (await opened(cv)).form.mark;
    assert.deepEqual(await sees(false, 2), { ...DRAWN, mark: await mark() });
    assert.deepEqual(
      [printed[0]?.title, printed[0]?.contact[0]],
      ["Cartographer", "rana@example.com"],
    );
    assert.equal(await sees(true), "noPicture");
    await gives();
    assert.deepEqual(await sees(true), { ...DRAWN, mark: await mark() });
    assert.deepEqual(
      drawn.map(({ files, pdf, page }) => [files, text(pdf), page]),
      [
        ["/drawing", JSON.stringify(printed[0]), 2],
        ["/drawing", text(OWN), 1],
      ],
    );
    drawing.answer = () => "unreadable";
    assert.equal(await sees(true), "noPicture");
    await gives("docx");
    assert.equal(await sees(true), "noPicture");
    assert.equal(drawn.length, 3);
  }));

void test("a screen reader gets a saved Arabic CV of two pages whole on the first one", () =>
  withPhoneAndCv(async ({ opened, value, cv, drawing }) => {
    const { form } = await opened(cv);
    const arabic = { ...form, language: "ar", summary: "ترسم الخرائط." };
    assert.equal(await value("saveCv", arabic), "done");
    drawing.answer = () => ({ ...DRAWN, pages: 2 });
    const { mark } = (await opened(cv)).form;
    const sees = async (page: number) =>
      readPicture(await value("cvPicture", { id: cv, own: false, page }));
    const first = await sees(1);
    assert(typeof first === "object");
    const lines = first.text.split("\n");
    assert.deepEqual([lines[0], lines.at(-1)], ["Rana Example", "SQL"]);
    for (const line of [arabic.summary, ...ROLE.bullets]) assert(lines.includes(line), line);
    assert.equal(first.onFirst, undefined);
    assert.deepEqual(await sees(2), { ...DRAWN, pages: 2, text: "", onFirst: true, mark });
  }));

void test("a page names the CV it was drawn from, also when that changed as it was drawn", () =>
  withPhoneAndCv(async ({ opened, value, cv, drawing, workspace }) => {
    const before = (await opened(cv)).form.mark;
    let changing: Promise<unknown> = Promise.resolve();
    drawing.answer = () => {
      changing = workspace(saveProfile({ ...PROFILE, email: "rana@example.org" }));
      return DRAWN;
    };
    const drawn = readPicture(await value("cvPicture", { id: cv, own: false, page: 1 }));
    await changing;
    assert.deepEqual(drawn, { ...DRAWN, mark: before });
    assert.notEqual((await opened(cv)).form.mark, before);
  }));

void test("a page past the end of a CV that got shorter is told apart from a refusal", () =>
  withPhoneAndCv(async ({ value, cv, drawing }) => {
    drawing.answer = () => "noPage";
    assert.equal(readPicture(await value("cvPicture", { id: cv, own: false, page: 2 })), "noPage");
  }));

void test("a CV that more applications used than fit one answer says how many there are", () =>
  withPhoneAndCv(async ({ opened, cv, workspace }) => {
    const job = { company: "Orchard Lane", roleTitle: "Shop manager", location: null };
    const uses = Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const numbers = Array.from({ length: LISTED_AT_ONCE + 2 }, (_, at) => at);
      yield* Effect.forEach(numbers, (at) =>
        addApplication({
          ...job,
          sourceUrl: `https://orchard-lane.example/jobs/${at}`,
          status: "applied",
        }),
      );
      yield* sql`UPDATE applications SET cv_id = ${Number(cv)}`;
    });
    await workspace(uses);
    const { applications, total, more } = (await opened(cv)).read.usedBy;
    assert.deepEqual(
      [applications.length, total, more],
      [LISTED_AT_ONCE, LISTED_AT_ONCE + 2, true],
    );
  }));

void test("a phone the person removed meanwhile changes no CV and gets no page of one", () =>
  withPhoneAndCv(async ({ opened, cv, served, saved, drawing }) => {
    const { form } = await opened(cv);
    let allowed = true;
    const lost = phoneAsker(() => allowed, 1);
    drawing.answer = () => {
      allowed = false;
      return DRAWN;
    };
    await assert.rejects(served.picture({ id: cv, own: false, page: 1 }, lost), Refused);
    const { id, mark } = form;
    const { template: _template, ...words } = form;
    const save = { ...words, template: "modern", title: "Taken over" } as const;
    await assert.rejects(served.save(save, lost));
    await assert.rejects(served.send({ id, own: false, mark }, lost));
    await assert.rejects(served.remove({ id, mark }, lost));
    await assert.rejects(served.open(cv, lost));
    assert.equal((await saved())?.title, "Cartographer");
    assert.equal(await served.save(save, THE_PAGE), "done");
  }));
