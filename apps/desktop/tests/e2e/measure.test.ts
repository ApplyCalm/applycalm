import assert from "node:assert/strict";
import { test } from "node:test";
import {
  contrast,
  iconFaults,
  mirrorFaults,
  nameFaults,
  overlapFaults,
  popupFaults,
  unjudgedFaults,
  structureFaults,
  textFaults,
} from "./measure.ts";
import type { Structure, TextRun } from "./page-facts.ts";

const box = { x: 0, y: 0, width: 100, height: 20 };
const run = (text: string, size = 14, owner = 0, boxes = [box]): TextRun => ({
  text,
  whole: text,
  size,
  owner,
  boxes,
  weight: 400,
  heavyAllowed: false,
});
const sound: Structure = {
  headings: [1, 2, 3, 2],
  crowded: [],
  forms: [["First name", "Last name"]],
  navigation: 6,
  sidebarButton: false,
  dialog: false,
  parts: [],
  width: 1280,
};
const icon = {
  name: "lucide lucide-plus",
  transform: "none",
  scale: "none",
  size: [16, 16],
};

void test("a weight above 500 is a fault, apart from where the brief allows it", () => {
  assert.equal(textFaults([{ ...run("Maya Haddad", 20), weight: 600 }]).length, 1);
  assert.deepEqual(
    textFaults([{ ...run("UI Engineer", 20), weight: 600, heavyAllowed: true }]),
    [],
  );
  assert.deepEqual(textFaults([{ ...run("Skills"), weight: 500 }]), []);
});

void test("text of 12 px is a fault only when it is body text, and under 12 px always", () => {
  assert.deepEqual(textFaults([run("2h", 12), run("09:40", 13)]), []);
  assert.equal(
    textFaults([run("A sentence long enough to be body text, read in full.", 12)]).length,
    1,
  );
  assert.equal(textFaults([run("2h", 11)]).length, 1);
});

void test("a date, a time or a number in the machine's form is a fault, an address is not", () => {
  for (const text of [
    "Applied 2026-11-17",
    "Ready since 09:40:12",
    "2026-11-17T09:40",
    "Salary 78000",
  ])
    assert.equal(textFaults([run(text)]).length, 1, text);
  for (const text of [
    "€78,000",
    "9:40 AM",
    "jobs/7204415",
    "Maya-Haddad-CV.pdf",
    "+44 7700 900481",
  ])
    assert.deepEqual(textFaults([run(text)]), [], text);
});

void test("an address, a file or a phone number excuses its own digits alone", () => {
  for (const text of [
    "Applied 2026-11-17 via jobs/7204415",
    "Maya-Haddad-CV.pdf, saved 15:21:05",
    "+44 7700 900481, called 2026-11-17",
    "Call +44 7700 900481 (2026-11-17)",
    "+44 7700 900481 - 2026-11-17",
    "+44 7700 900481 15:21:05",
    "+44 7700 900481 9:21:05",
    "+44 7700 900481 78000",
    "Raised by +15000",
    "+15000 - 20000",
    "78000 a year, jobs/7204415",
  ])
    assert.equal(textFaults([run(text)]).length, 1, text);
  for (const text of [
    "Call +44 7700 900481 today",
    "+1 (555) 010-0142",
    "+201001234567",
    "Maya-Haddad-20261117.pdf, from jobs/7204415",
    "maya.12345@example.com",
  ])
    assert.deepEqual(textFaults([run(text)]), [], text);
});

void test("a number of which a menu hides a part is judged by all of it", () => {
  const phone = "Call +44 7700 900481 today";
  assert.deepEqual(textFaults([{ ...run("900481 today"), whole: phone }]), []);
  const date = { ...run("2026-11-17"), whole: "+44 7700 900481, 2026-11-17" };
  assert.equal(textFaults([date]).length, 1);
  assert.deepEqual(textFaults([{ ...run("Applied"), whole: "2026-11-17 Applied" }]), []);
});

void test("text of one element that lies over another element's text is a fault", () => {
  const over = { x: 50, y: 5, width: 100, height: 20 };
  assert.equal(overlapFaults([run("one", 14, 0), run("two", 14, 1, [over])]).length, 1);
  const below = { x: 0, y: 20, width: 100, height: 20 };
  assert.deepEqual(overlapFaults([run("one", 14, 0), run("two", 14, 1, [below])]), []);
  assert.deepEqual(overlapFaults([run("one", 14, 0), run("two", 14, 0, [over])]), []);
});

void test("one first-level heading, no skipped level, one current entry and no twin labels", () => {
  assert.deepEqual(structureFaults(sound), []);
  assert.equal(structureFaults({ ...sound, headings: [1, 1] }).length, 1);
  assert.equal(structureFaults({ ...sound, headings: [1, 3] }).length, 1);
  assert.equal(structureFaults({ ...sound, crowded: ["nav"] }).length, 1);
  assert.equal(structureFaults({ ...sound, forms: [["Email", "Email"]] }).length, 1);
  assert.equal(structureFaults({ ...sound, navigation: 0 }).length, 1);
  // At the smallest size the sidebar hides behind its button (DESIGN.md, Panes).
  assert.deepEqual(structureFaults({ ...sound, navigation: 0, sidebarButton: true }), []);
});

void test("a page that does not name the product is a fault", () => {
  assert.deepEqual(nameFaults([run("ApplyCalm")], "ApplyCalm", false), []);
  assert.equal(nameFaults([run("Workspace")], "ApplyCalm", false).length, 1);
  assert.deepEqual(nameFaults([run("Workspace")], "ApplyCalm", true), []);
});

void test("contrast follows WCAG: black on white is 21 to 1, and a colour with alpha is unread", () => {
  assert.equal(contrast("rgb(0, 0, 0)", "rgb(255, 255, 255)"), 21);
  assert.equal(contrast("rgb(0, 0, 0)", "rgba(0, 0, 0, 0)"), undefined);
  assert.equal(contrast("oklch(0.5 0 0)", "rgb(255, 255, 255)"), undefined);
});

void test("an icon under 3 to 1, or an unflipped pointing icon in Arabic, is a fault", () => {
  const quiet = { ...icon, color: "rgb(200, 200, 200)", background: "rgb(255, 255, 255)" };
  assert.equal(iconFaults([quiet], false).length, 1);
  const pointing = {
    ...icon,
    name: "lucide lucide-arrow-left",
    color: "rgb(0, 0, 0)",
    background: "rgb(255, 255, 255)",
  };
  assert.deepEqual(iconFaults([pointing], false), []);
  assert.equal(iconFaults([pointing], true).length, 1);
  assert.deepEqual(iconFaults([{ ...pointing, scale: "-1 1" }], true), []);
});

void test("icons in more than one size are a fault", () => {
  const ink = { ...icon, color: "rgb(0, 0, 0)", background: "rgb(255, 255, 255)" };
  assert.deepEqual(iconFaults([ink, { ...ink, size: [16, 16] }], false), []);
  assert.equal(iconFaults([ink, { ...ink, size: [14, 14] }], false).length, 1);
  assert.deepEqual(iconFaults([ink, { ...ink, size: [16, 14] }], false), [
    "Icons in 2 sizes: 14, 16 px",
  ]);
});

const pane = (start: number, end: number) => [{ part: "browser", start, end, atEnd: false }];
const picker = (start: number, end: number) => [{ part: "picker", start, end, atEnd: true }];
const UNMARKED = { part: "picker", start: 39, end: 293, atEnd: false };

void test("the agent picker meets the end of its slot in English and the start in Arabic", () => {
  const slot = { start: 32, end: 310 };
  const en = { part: "agent-picker", start: 120, end: 310, atEnd: true, slot };
  const ar = { part: "agent-picker", start: 32, end: 194, atEnd: false, slot };
  assert.deepEqual(mirrorFaults([en], [ar]), []);
  assert.equal(mirrorFaults([{ ...en, end: 308 }], [ar]).length, 1);
  assert.equal(mirrorFaults([en], [{ ...ar, start: 34 }]).length, 1);
  assert.equal(mirrorFaults([en], [{ ...ar, atEnd: true }]).length, 1);
  assert.equal(mirrorFaults([en], [{ ...ar, slot: { start: 32, end: 315 } }]).length, 1);
  assert.equal(
    mirrorFaults([en], [{ part: ar.part, start: 32, end: 194, atEnd: false }]).length,
    1,
  );
});

void test("a part is compared by its start edge in Arabic and English, whatever its width", () => {
  const english = pane(360, 960);
  assert.deepEqual(mirrorFaults(english, pane(361, 960)), []);
  // Its words are narrower in Arabic, so its end moves and its start stays.
  assert.deepEqual(mirrorFaults(english, pane(360, 930)), []);
  // The pane before it grew, so it starts later and still ends at the page's end.
  assert.deepEqual(mirrorFaults(english, pane(420, 960)), [
    "browser starts at 420 in Arabic and 360 in English",
  ]);
  assert.equal(mirrorFaults(english, pane(362, 960)).length, 1);
  // At the right of a 960 px page in both languages, so not mirrored.
  assert.equal(mirrorFaults(english, pane(0, 600)).length, 1);
  assert.deepEqual(mirrorFaults(english, []), ["The Arabic page has no browser"]);
});

const steps = (...starts: readonly number[]) =>
  starts.map((start) => ({ part: "step", start, end: 400, atEnd: false }));

void test("parts of one name are compared each with its own, and one too few or too many is told", () => {
  assert.deepEqual(mirrorFaults(steps(32, 32), steps(32, 38)), [
    "step starts at 38 in Arabic and 32 in English",
  ]);
  assert.deepEqual(mirrorFaults(steps(32, 32), steps(38, 32)), [
    "step starts at 38 in Arabic and 32 in English",
  ]);
  assert.deepEqual(mirrorFaults(steps(32, 60), steps(33, 60)), []);
  assert.deepEqual(mirrorFaults(steps(32, 32), steps(32)), [
    "step counts 1 in Arabic and 2 in English",
  ]);
  assert.deepEqual(mirrorFaults(steps(32), steps(32, 32)), [
    "step counts 2 in Arabic and 1 in English",
  ]);
  assert.deepEqual(mirrorFaults([], steps(32)), ["The English page has no step"]);
});

// The owner chose the mark on 2026-12-08: a part at its row's end keeps its end edge, and its
// start edge follows the width of its words.
void test("a part marked as at its row's end is compared by its end edge", () => {
  const english = picker(39, 293);
  assert.deepEqual(mirrorFaults(english, picker(34, 293)), []);
  assert.deepEqual(mirrorFaults(english, picker(34, 294)), []);
  // Its start stays and its end moves, which only a part at a row's start may do.
  assert.deepEqual(mirrorFaults(english, picker(39, 298)), [
    "picker ends at 298 in Arabic and 293 in English",
  ]);
  assert.equal(mirrorFaults(english, picker(34, 295)).length, 1);
  // Pinned to the left of a 960 px page in both languages.
  assert.equal(mirrorFaults(english, picker(667, 921)).length, 1);
  // The same width, 5 px nearer the page's start.
  assert.equal(mirrorFaults(english, picker(34, 288)).length, 1);
});

void test("a part marked as at its row's end in one language only is a fault", () => {
  const fault = ["picker is marked as at its row's end in one language only"];
  assert.deepEqual(mirrorFaults(picker(39, 293), [{ ...UNMARKED, start: 34 }]), fault);
  assert.deepEqual(mirrorFaults([UNMARKED], picker(39, 293)), fault);
  // The edge the English mark chooses differs too, and the part is named once, for its mark.
  assert.deepEqual(mirrorFaults(picker(39, 293), [{ ...UNMARKED, end: 298 }]), fault);
  assert.deepEqual(mirrorFaults([UNMARKED], picker(34, 293)), fault);
});

void test("a popup over the browser's page is a fault", () => {
  const page = { x: 600, y: 80, width: 680, height: 720 };
  assert.equal(popupFaults([{ x: 500, y: 100, width: 200, height: 100 }], page).length, 1);
  assert.deepEqual(popupFaults([{ x: 300, y: 100, width: 200, height: 100 }], page), []);
});

void test("short text axe cannot judge is measured here, at 4.5 to 1", () => {
  const white = "rgb(255, 255, 255)";
  assert.deepEqual(
    unjudgedFaults([{ target: "dd", color: "rgb(0, 0, 0)", background: white }]),
    [],
  );
  assert.equal(
    unjudgedFaults([{ target: "dd", color: "rgb(150, 150, 150)", background: white }]).length,
    1,
  );
  assert.equal(unjudgedFaults([{ target: "dd", color: "", background: white }]).length, 1);
});
