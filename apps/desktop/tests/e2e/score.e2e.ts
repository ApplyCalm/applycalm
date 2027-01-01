// The score of the fill engine on forms that once won points for answers they did not hold. Each
// form is made up, and the scorer opens it hidden, as score.ts does with a saved one.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { parseResult, runHost, type Scored, type Way } from "../saved/run-host.ts";
import { copyPlace, startSavedServer } from "../saved/server.ts";
import { LIMIT, watchFront } from "./app.ts";

const neverInFront = watchFront("com.github.Electron");
const root = mkdtempSync(join(tmpdir(), "applycalm-score-"));
after(() => rmSync(root, { recursive: true, force: true }));
const copies = join(root, "copies");
mkdirSync(copies);

const pageOf = (body: string) =>
  `<!doctype html><html lang="en"><meta charset="utf-8"><title>Orchard Lane</title><main><h1>Reader position</h1>${body}</main></html>`;

/** Keeps `body` as the saved copy of `address`. */
function keepCopy(address: string, type: string, body: string): void {
  const place = copyPlace(copies, address);
  writeFileSync(place, body);
  const front = { address, status: 200, type, location: null };
  writeFileSync(place.replace(/\.body$/, ".json"), JSON.stringify(front));
}

/** What the scorer writes of `form` with `body` for its page. */
async function resultOf(form: Scored, way: Way, body: string) {
  keepCopy(form.address, "text/html; charset=utf-8", pageOf(body));
  const server = await startSavedServer({ folder: copies });
  try {
    const questions = join(root, "questions.json");
    writeFileSync(questions, JSON.stringify({ questions: [] }));
    const folder = join(root, form.name);
    const known = form.questions === undefined ? undefined : questions;
    return parseResult(
      readFileSync(await runHost(form, server, { way, questions: known, folder }), "utf8"),
    ).scores;
  } finally {
    await server.close();
  }
}

/** What each question of `form` shows at the end, and whether that is a point. */
const scored = async (form: Scored, way: Way, body: string) =>
  (await resultOf(form, way, body)).map(({ label, shows, filled }) => ({ label, shows, filled }));

const field = (id: string, label: string, more = "") =>
  `<div><label for="${id}">${label}</label><input id="${id}" required ${more}></div>`;

const office = (id: string, name: string) =>
  `<p>Office ${id} *</p><p><label><input id="${id}" type="checkbox" required> ${name}</label></p>`;

/** Words of a page that name the file before anyone attached it. */
const HINT = "<p>Example of a local file name is cv.pdf</p>";
const CLEARS = `type="file" accept=".pdf" onchange="this.value=''"`;

/** One of Lever's questions, with `inside` for its field. */
const leverItem = (name: string, inside: string) =>
  `<li><div><div><p>${name}</p><p>✱</p></div><div>${inside}</div></div></li>`;

const box = (id: string) => `<p><label><input id="${id}" type="checkbox"> I agree</label></p>`;

void test(
  "a refused act, an emptied field and the second of two alike earn no point",
  LIMIT,
  async () => {
    const address = "https://job-boards.greenhouse.io/orchard/jobs/1";
    const fields = await scored(
      { name: "refused", address, questions: `${address}?questions=true` },
      "known",
      `<p>Example attachment name cv.pdf</p><form>
        ${field("first", "First name")}${field("second", "First name", "readonly")}
        ${field("email", "Email")}${field("last", "Last name")}
        ${field("salary", "Salary", 'readonly value="4000"')}</form>
      <script>document.querySelector("#last").addEventListener("input", () => {
        document.querySelector("#email").value = "";
      });</script>`,
    );
    assert.deepEqual(fields, [
      { label: "Resume/CV", shows: "", filled: false },
      { label: "First name", shows: "Rana", filled: true },
      { label: "First name", shows: "", filled: false },
      { label: "Email", shows: "", filled: false },
      { label: "Last name", shows: "Haddad", filled: true },
      { label: "Salary", shows: "4000", filled: false },
    ]);
  },
);

void test(
  "a field emptied later and a box unticked by the CV earn no point on any site",
  LIMIT,
  async () => {
    const fields = await scored(
      { name: "emptied", address: "https://careers.orchard.example/apply" },
      "any",
      `<form>${field("salary", "Salary 4000")}${field("first", "First name")}
        <div><label for="cv">Resume/CV</label><input id="cv" type="file" accept=".pdf"></div>
        <p id="file"></p>${box("terms")}${box("calls")}
        <button id="send" disabled>Submit</button></form>
      <script>const at = (id) => document.getElementById(id);
        at("first").addEventListener("input", () => { at("salary").value = ""; });
        at("cv").addEventListener("change", () => {
          at("file").textContent = at("cv").files[0].name;
          at("send").disabled = false;
          at("calls").checked = false;
        });</script>`,
    );
    assert.deepEqual(fields, [
      { label: "Salary 4000", shows: "", filled: false },
      { label: "First name", shows: "Rana", filled: true },
      { label: "I agree", shows: "I agree", filled: true },
      { label: "I agree", shows: "", filled: false },
      { label: "Resume/CV", shows: "cv.pdf", filled: true },
    ]);
  },
);

void test("a field that went leaves its point to no other one of its name", LIMIT, async () => {
  const fields = await scored(
    { name: "went", address: "https://careers.orchard.example/went" },
    "any",
    `<form><div id="work">${field("one", "Email")}</div>${field("two", "Email")}
      <div><label for="cv">Resume/CV</label><input id="cv" type="file" accept=".pdf"></div>
      <p id="file"></p></form>
    <script>const at = (id) => document.getElementById(id);
      at("cv").addEventListener("change", () => {
        at("file").textContent = at("cv").files[0].name;
        at("work").remove();
      });</script>`,
  );
  assert.deepEqual(fields, [
    { label: "Email", shows: "", filled: false },
    { label: "Email", shows: "rana.haddad@example.com", filled: true },
    { label: "Resume/CV", shows: "cv.pdf", filled: true },
  ]);
});

void test("a field drawn above one that was answered is asked too", LIMIT, async () => {
  const fields = await scored(
    { name: "above", address: "https://careers.orchard.example/above" },
    "any",
    `<form><div id="work">${field("one", "Email")}</div></form>
    <script>document.querySelector("#one").addEventListener("input", () => {
      document.querySelector("#work").insertAdjacentHTML("beforebegin",
        '<div><label for="two">Email</label><input id="two" required readonly></div>');
    }, { once: true });</script>`,
  );
  assert.deepEqual(fields, [
    { label: "Email", shows: "rana.haddad@example.com", filled: true },
    { label: "Email", shows: "", filled: false },
  ]);
});

void test("a box drawn as part-ticked counts only while it is ticked too", LIMIT, async () => {
  const fields = await scored(
    { name: "mixed", address: "https://careers.orchard.example/offices" },
    "any",
    `<form>${office("one", "Yerevan, Armenia")}${office("two", "Cork, Ireland")}
      <div><label for="cv">Resume/CV</label><input id="cv" type="file" accept=".pdf"></div>
      <p id="file"></p></form>
    <script>const at = (id) => document.getElementById(id);
      for (const id of ["one", "two"])
        at(id).addEventListener("change", () => { at(id).indeterminate = at(id).checked; });
      at("cv").addEventListener("change", () => {
        at("file").textContent = at("cv").files[0].name;
        at("two").checked = false;
      });</script>`,
  );
  assert.deepEqual(fields, [
    { label: "Yerevan, Armenia", shows: "Yerevan, Armenia", filled: true },
    { label: "Cork, Ireland", shows: "", filled: false },
    { label: "Resume/CV", shows: "cv.pdf", filled: true },
  ]);
});

void test("a file counts for the one field that still holds it or names it", LIMIT, async () => {
  const lever = await scored(
    { name: "files", address: "https://jobs.lever.co/orchard/2/apply" },
    "known",
    `${HINT}<ul>
      ${leverItem("Resume one", `<input aria-label="Resume one" ${CLEARS}>`)}
      ${leverItem(
        "Resume two",
        `<input aria-label="Resume two" type="file" accept=".pdf"
          onchange="this.nextElementSibling.hidden = false"><button type="button" hidden>Remove</button>
        <p>If you are unable to upload your CV, email us</p>`,
      )}
      ${leverItem(
        "Resume three",
        `<button type="button" onclick="this.nextElementSibling.click()">Attach resume</button>
        <input type="file" hidden onchange="this.nextElementSibling.textContent = this.files[0].name"><p></p>
        <p>If you are unable to upload your CV, email us</p>`,
      )}</ul>`,
  );
  assert.deepEqual(
    lever.map(({ shows, filled }) => [shows, filled]),
    [
      ["", false],
      ["cv.pdf", true],
      ["cv.pdf", true],
    ],
  );
});

void test("a file name the page showed before is no sign of the CV", LIMIT, async () => {
  const any = await scored(
    { name: "cleared", address: "https://careers.orchard.example/cleared" },
    "any",
    `${HINT}<form>${field("first", "First name")}
      <div><label for="cv">Resume/CV</label><input id="cv" ${CLEARS}></div></form>`,
  );
  assert.deepEqual(any, [
    { label: "First name", shows: "Rana", filled: true },
    { label: "Resume/CV", shows: "", filled: false },
  ]);
  const address = "https://job-boards.greenhouse.io/orchard/jobs/2";
  const greenhouse = await scored(
    { name: "cleared-known", address, questions: `${address}?questions=true` },
    "known",
    `${HINT}<form><div role="group" aria-label="Resume/CV"><input aria-label="Attach" ${CLEARS}></div>
      ${field("first", "First name")}</form>`,
  );
  assert.deepEqual(greenhouse, [
    { label: "Resume/CV", shows: "", filled: false },
    { label: "First name", shows: "Rana", filled: true },
  ]);
});

/** A file field's handler that says `words` under it, and leaves the file in it. */
const says = (words: string) =>
  `onchange="this.closest('div').querySelector('p').textContent = '${words}'"`;

void test(
  "a CV the page refuses earns no point while its field still holds it",
  LIMIT,
  async () => {
    const any = await scored(
      { name: "refused-cv", address: "https://careers.orchard.example/refused" },
      "any",
      `<form>${field("first", "First name")}<div role="group" aria-label="Resume/CV">
      <input id="cv" aria-label="Attach" type="file" accept=".pdf" ${says("Upload failed for cv.pdf.")}>
      <p></p></div></form>`,
    );
    assert.deepEqual(any, [
      { label: "First name", shows: "Rana", filled: true },
      { label: "Attach Resume/CV", shows: "", filled: false },
    ]);
    const input = `<input aria-label="Resume" type="file" accept=".pdf" ${says("فشل تحميل الملف cv.pdf")}>`;
    const lever = await scored(
      { name: "refused-lever", address: "https://jobs.lever.co/orchard/3/apply" },
      "known",
      `<ul>${leverItem("Resume", `${input}<p></p>`)}</ul>`,
    );
    assert.deepEqual(
      lever.map(({ shows, filled }) => [shows, filled]),
      [["", false]],
    );
  },
);

/** What the scorer writes of a form that `instead` takes the place of once it has the CV. */
const gone = (name: string, instead: string) =>
  scored(
    { name, address: `https://careers.orchard.example/${name}` },
    "any",
    `<form>${field("first", "First name")}
      <div><label for="cv">Resume/CV</label><input id="cv" type="file" accept=".pdf"></div></form>
    <script>document.querySelector("#cv").addEventListener("change", () => {
      document.querySelector("main").innerHTML = '${instead}';
    });</script>`,
  );

void test("a form that an error took the place of keeps no point", LIMIT, async () => {
  assert.deepEqual(await gone("replaced", "<h2>Upload failed. Start again.</h2>"), [
    { label: "First name", shows: "", filled: false },
    { label: "Resume/CV", shows: "", filled: false },
  ]);
  const dialog = '<div role="dialog" aria-label="Your CV">Read from your CV</div>';
  assert.deepEqual(await gone("covered", dialog), [
    { label: "First name", shows: "Rana", filled: true },
    { label: "Resume/CV", shows: "cv.pdf", filled: true },
  ]);
});

void test("the person's press goes to the button of its name that shows", LIMIT, async () => {
  const fields = await scored(
    { name: "press", address: "https://careers.orchard.example/press", opens: ["Next"] },
    "any",
    `<button style="width:0;height:0;padding:0;border:0;overflow:hidden">Next</button>
    <form hidden>${field("first", "First name")}</form>
    <button onclick="document.querySelector('form').hidden = false">Next</button>`,
  );
  assert.deepEqual(fields, [{ label: "First name", shows: "Rana", filled: true }]);
});

void test("a date the person must give is tried once, and keeps the reason", LIMIT, async () => {
  const [date, ...more] = await resultOf(
    { name: "frame", address: "https://careers.orchard.example/frame" },
    "any",
    `<button type="button">Help</button><iframe sandbox="allow-scripts" srcdoc='<label>Start date<input required></label>'></iframe>`,
  );
  assert.deepEqual(more, []);
  assert.equal(date?.asked, "2026-06-01");
  assert.deepEqual(date.answer, { handoff: "site_not_confirmed", pageConfirmed: true });
});

void test("a page that shows no question fails, and gives no empty score", LIMIT, async () => {
  const form = { name: "waiting", address: "https://jobs.lever.co/orchard/1/apply" };
  await assert.rejects(
    scored(form, "known", "<p>Loading application form</p>"),
    /score-host\.ts failed on waiting: [^]*The form shows no question to fill/,
  );
});

void test("the scorer never came to the front while the tests ran", neverInFront);
