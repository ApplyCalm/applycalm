// A file from the phone for a CV on the computer (ARCHITECTURE §8): its parts in order, what the
// computer turns away by its own rules, and what becomes of half a file. The calls run over a real
// socket and in a real workspace. Made-up CVs only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { CV_FILE_BYTES_MAX, CvFileAnswer, FILE_PART_BYTES } from "@applycalm/core/phone-link/cvs";
import { saveProfile } from "@applycalm/core/profile";
import { zip } from "../../../../packages/resume-engine/src/zip.ts";
import { Schema } from "effect";
import { phoneAsker, Refused, THE_PAGE } from "../../src/main/asker.ts";
import { FileParts } from "../../src/main/phone-file.ts";
import { scriptedPhone } from "../scripted-phone.ts";
import { asks, OWN, PROFILE, withPhoneAndCv } from "./phone-cvs-setup.ts";
import { isAllowed } from "./phone-desk.ts";

const fixture = (name: string) =>
  readFileSync(
    fileURLToPath(
      new URL(`../../../../packages/resume-engine/tests/fixtures/${name}`, import.meta.url),
    ),
  );
const PDF = fixture("cv.pdf");
const text = (words: string) => new TextEncoder().encode(words);
const answer = Schema.decodeUnknownSync(CvFileAnswer);

interface Sent {
  readonly id: string;
  readonly mark: string;
  readonly name?: string;
  readonly size?: number;
  readonly from?: number;
}
/** The part of `file` from `from` to `to`, as a phone sends it. */
const part = (file: Uint8Array, sent: Sent, to = file.length) => {
  const { name = "Rana’s CV.pdf", size = file.length, from = 0 } = sent;
  const bytes = Buffer.from(file.subarray(from, to)).toString("base64");
  return { id: sent.id, mark: sent.mark, name, size, from, bytes };
};
/** Whether the workspace holds any file of a CV. */
const holds = (folder: string) =>
  existsSync(join(folder, "cvs")) && readdirSync(join(folder, "cvs")).length > 0;

void test("a file sent in parts becomes the CV's own, byte for byte, and goes to employers", () =>
  withPhoneAndCv(async ({ opened, value, cv, folder }) => {
    const { mark } = (await opened(cv)).form;
    const half = Math.floor(PDF.length / 2);
    const sent = { id: cv, mark };
    assert.equal(answer(await value("addCvOwnFile", part(PDF, sent, half))), "more");
    assert.equal(holds(folder), false);
    const last = part(PDF, { ...sent, from: half });
    assert.equal(answer(await value("addCvOwnFile", last)), "done");
    assert.deepEqual(readFileSync(join(folder, "cvs", cv, "Rana’s CV.pdf")), PDF);
    const { file, mark: next } = (await opened(cv)).read;
    assert.deepEqual(file, { name: "Rana’s CV.pdf", kind: "pdf", hasText: true, goes: true });
    assert.notEqual(next, mark);
    assert.equal(await value("chooseCvSent", { id: cv, own: false, mark: next }), "done");
    assert.equal((await opened(cv)).read.file?.goes, false);
  }));

void test("a Word file and a scan are taken as on the computer, and take the place of another", () =>
  withPhoneAndCv(async ({ opened, value, cv, gives, folder }) => {
    await gives();
    const give = async (file: Uint8Array, name: string) => {
      const { mark } = (await opened(cv)).form;
      assert.equal(await value("addCvOwnFile", part(file, { id: cv, mark, name })), "done");
      return (await opened(cv)).read.file;
    };
    const word = { name: "Rana.docx", kind: "docx", hasText: true, goes: true };
    assert.deepEqual(await give(fixture("cv.docx"), "Rana.docx"), word);
    const scan = { name: "scan.pdf", kind: "pdf", hasText: false, goes: true };
    assert.deepEqual(await give(fixture("blank.pdf"), "scan.pdf"), scan);
    assert.deepEqual(readdirSync(join(folder, "cvs", cv)), ["scan.pdf"]);
  }));

void test("a name that reads as a path is a name alone, and stays in the CV's folder", () =>
  withPhoneAndCv(async ({ opened, value, cv, folder }) => {
    for (const name of ["../../../out.pdf", "C:\\Users\\out.pdf", "/etc/out.pdf", ".."]) {
      const { mark } = (await opened(cv)).form;
      assert.equal(await value("addCvOwnFile", part(PDF, { id: cv, mark, name })), "done");
      const held = name === ".." ? "CV.pdf" : "out.pdf";
      assert.deepEqual(readdirSync(join(folder, "cvs", cv)), [held]);
      assert.deepEqual(readdirSync(join(folder, "cvs")), [cv]);
    }
  }));

void test("a file that is too large, of another kind or damaged is turned away, and none is kept", () =>
  withPhoneAndCv(async ({ opened, value, cv, folder }) => {
    const { mark } = (await opened(cv)).form;
    const size = CV_FILE_BYTES_MAX + 1;
    const cases = [
      ["tooBig", part(PDF, { id: cv, mark, size })],
      ["notCv", part(text("Just some notes"), { id: cv, mark })],
      // Told from the first part, before the rest is sent.
      ["notCv", part(text("Just some notes"), { id: cv, mark, size: 4000 })],
      ["notCv", part(text(""), { id: cv, mark })],
      // A ZIP that holds no Word document.
      ["notCv", part(Uint8Array.of(0x50, 0x4b, 3, 4, 9), { id: cv, mark, name: "a.docx" })],
      ["unopened", part(text("%PDF-1.7 and no more"), { id: cv, mark })],
    ] as const;
    for (const [why, sent] of cases) assert.equal(await value("addCvOwnFile", sent), why);
    assert.equal(holds(folder), false);
    assert.equal((await opened(cv)).form.mark, mark);
  }));

void test("a small Word file that unpacks to more than a CV may have is turned away unread", () =>
  withPhoneAndCv(async ({ opened, value, cv, folder }) => {
    const { mark } = (await opened(cv)).form;
    const body = Buffer.alloc(CV_FILE_BYTES_MAX + 1, " ");
    const bomb = zip([{ name: "word/document.xml", data: body }]);
    assert.ok(bomb.length < FILE_PART_BYTES);
    const sent = part(bomb, { id: cv, mark, name: "Rana.docx" });
    assert.equal(await value("addCvOwnFile", sent), "tooBig");
    assert.equal(holds(folder), false);
  }));

void test("a CV with more text than an agent gets in one message is taken all the same", () =>
  withPhoneAndCv(async ({ opened, value, cv }) => {
    const { mark } = (await opened(cv)).form;
    const words = "Drew train routes. ".repeat(1500);
    const open =
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">';
    const body = `${open}<w:body><w:p><w:r><w:t>${words}</w:t></w:r></w:p></w:body></w:document>`;
    const types = '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>';
    const long = zip([
      { name: "[Content_Types].xml", data: Buffer.from(types) },
      { name: "word/document.xml", data: Buffer.from(body) },
    ]);
    const sent = part(long, { id: cv, mark, name: "Rana.docx" });
    assert.equal(await value("addCvOwnFile", sent), "done");
    assert.equal((await opened(cv)).read.file?.hasText, true);
  }));

void test("a part that does not follow the last one drops the file", () =>
  withPhoneAndCv(async ({ opened, value, cv, folder }) => {
    const { mark } = (await opened(cv)).form;
    const sent = { id: cv, mark };
    const first = part(PDF, sent, 100);
    const rest = part(PDF, { ...sent, from: 100 });
    const wrong = [
      part(PDF, { ...sent, from: 200 }),
      { ...rest, name: "Other.pdf" },
      { ...rest, size: PDF.length + 1 },
      { ...rest, id: "9" },
      { ...rest, mark: "a".repeat(64) },
      // It is longer than the first part said.
      { ...rest, bytes: Buffer.alloc(PDF.length).toString("base64") },
      { ...rest, bytes: "" },
    ];
    for (const next of wrong) {
      assert.equal(await value("addCvOwnFile", first), "more");
      assert.equal(await value("addCvOwnFile", next), "apart");
      assert.equal(await value("addCvOwnFile", rest), "apart", "nothing is left of the file");
    }
    assert.equal(holds(folder), false);
    // Another file takes the place of one that was not finished.
    assert.equal(await value("addCvOwnFile", first), "more");
    assert.equal(await value("addCvOwnFile", part(PDF, sent)), "done");
  }));

void test("half a file is gone with the connection, and the phone begins again on a new one", () =>
  withPhoneAndCv(async ({ opened, value, cv, phone, invite, desk }) => {
    const { mark } = (await opened(cv)).form;
    const sent = { id: cv, mark };
    assert.equal(await value("addCvOwnFile", part(PDF, sent, 100)), "more");
    phone.leave();
    const again = scriptedPhone(invite, phone.own);
    assert.deepEqual(await again.next(), { type: "opened" });
    await isAllowed(again);
    const back = asks(again);
    const rest = part(PDF, { ...sent, from: 100 });
    assert.equal(await back.value("addCvOwnFile", rest), "apart");
    assert.equal(await back.value("addCvOwnFile", part(PDF, sent)), "done");
    assert.deepEqual(desk.faults, []);
  }));

void test("a CV that changed or went meanwhile gets no file, told before the rest is sent", () =>
  withPhoneAndCv(async ({ opened, value, cv, workspace, folder }) => {
    const { mark } = (await opened(cv)).form;
    const sent = { id: cv, mark };
    const rest = part(PDF, { ...sent, from: 100 });
    assert.equal(await value("addCvOwnFile", part(PDF, sent, 100)), "more");
    await workspace(saveProfile({ ...PROFILE, email: "rana@example.org" }));
    assert.equal(await value("addCvOwnFile", rest), "changedSince");
    assert.equal(await value("addCvOwnFile", part(PDF, sent, 100)), "changedSince");
    assert.equal(await value("addCvOwnFile", rest), "apart");
    const { mark: now } = (await opened(cv)).form;
    assert.equal(await value("removeCv", { id: cv, mark: now }), "done");
    assert.equal(await value("addCvOwnFile", part(PDF, sent, 100)), "gone");
    assert.equal(await value("addCvOwnFile", part(PDF, sent)), "gone");
    assert.equal(holds(folder), false);
  }));

void test("a part with input past its limits is refused", () =>
  withPhoneAndCv(async ({ opened, call, cv, folder }) => {
    const { mark } = (await opened(cv)).form;
    const good = part(OWN, { id: cv, mark });
    const { mark: _mark, ...unmarked } = good;
    const bad: readonly Schema.Json[] = [
      unmarked,
      { ...good, name: "" },
      { ...good, name: "a".repeat(256) },
      { ...good, size: -1 },
      { ...good, from: 0.5 },
      { ...good, bytes: "not base64!" },
      { ...good, bytes: Buffer.alloc(FILE_PART_BYTES + 3).toString("base64") },
    ];
    for (const input of bad)
      assert.equal(
        (await call("addCvOwnFile", input)).done,
        false,
        JSON.stringify(input).slice(0, 80),
      );
    assert.equal(holds(folder), false);
  }));

void test("a phone the person removed as the file was read adds none, and the page has no parts", () =>
  withPhoneAndCv(async ({ opened, cv, served, folder }) => {
    const { mark } = (await opened(cv)).form;
    const whole = { ...part(PDF, { id: cv, mark }), bytes: new Uint8Array(PDF) };
    let asked = 0;
    // It is allowed as the part comes, and not any more once the file was read.
    const lost = { ...phoneAsker(() => (asked += 1) <= 1, 1), parts: new FileParts() };
    await assert.rejects(served.give(whole, lost));
    assert.equal(asked, 2);
    await assert.rejects(served.give(whole, THE_PAGE), Refused);
    assert.equal(holds(folder), false);
  }));
