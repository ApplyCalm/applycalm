import assert from "node:assert/strict";
import { test } from "node:test";
import { cvControlsIn, dialogOver, readKeepsCv } from "./any-cv.ts";

/** The controls that take the CV among `lines`, which stand under a heading that names it. */
const underResume = (...lines: readonly string[]) =>
  cvControlsIn(['- heading "Resume" [level=2] [ref=e5]', ...lines].join("\n")).map(
    ({ ref }) => ref,
  );

void test("a heading that names the CV gives it no control of another paper", () => {
  assert.deepEqual(underResume('- button "Upload cover letter" [ref=e1]'), []);
  assert.deepEqual(underResume("- text: Cover letter", '- button "Upload" [ref=e1]'), []);
  const told = "- text: Please upload your cover letter here";
  assert.deepEqual(underResume(told, '- button "Upload" [ref=e1]'), []);
  assert.deepEqual(underResume('- button "Upload portfolio" [ref=e1]'), []);
  const spare = "- text: Cover letter (not required)";
  assert.deepEqual(underResume(spare, '- button "Upload" [ref=e1]'), []);
  const sized = ["- text: Cover letter", "- text: PDF, max 5 MB", '- button "Upload" [ref=e1]'];
  assert.deepEqual(underResume(...sized), []);
  assert.deepEqual(underResume('- button "Upload" [ref=e1]'), ["e1"]);
  assert.deepEqual(underResume('- button "Upload CV and cover letter" [ref=e1]'), ["e1"]);
  for (const hint of [
    "No cover letter required",
    "Kein Anschreiben erforderlich",
    "You may add a cover letter to the same file",
  ])
    assert.deepEqual(underResume(`- text: ${hint}`, '- button "Upload" [ref=e1]'), ["e1"], hint);
});

const FORM = ['- textbox "First name" [ref=e1]', '- button "Attach resume" [ref=e2]'].join("\n");

/** Whether `now` still says that the form has the CV, which its button took before. */
function keeps(now: string): boolean | undefined {
  const [control] = cvControlsIn(FORM);
  assert.ok(control !== undefined);
  return readKeepsCv(now, { tree: FORM, given: { control, nth: 0 } });
}

void test("a form that went keeps the CV only under a dialog that opened over it", () => {
  assert.equal(keeps('- heading "Upload failed. Start again." [level=2] [ref=e5]'), false);
  assert.equal(keeps('- dialog "Read from your CV" [ref=e5]'), true);
  assert.equal(keeps('- alertdialog "Read from your CV"'), true);
  assert.equal(keeps('- dialog "Your CV" [ref=e5]:\n  - text: The upload failed'), false);
  assert.equal(keeps('- dialog "Cannot upload resume" [ref=e5]'), false);
  assert.equal(keeps('- dialog "Your CV" [ref=e5]:\n  - text: We could not parse your CV'), true);
});

void test("a dialog that was there before is none that opened over the form", () => {
  const cookies = '- dialog "Cookies" [ref=e9]:\n  - button "Accept" [ref=e10]';
  assert.equal(dialogOver(cookies, `${FORM}\n${cookies}`), undefined);
  assert.deepEqual(dialogOver(cookies, FORM), cookies.split("\n"));
  assert.equal(dialogOver(cookies.replace("e9", "e2"), `${FORM}\n${cookies}`), undefined);
  assert.deepEqual(dialogOver('- dialog "Chat"\n- alertdialog "Cannot upload resume"', FORM), [
    '- dialog "Chat"',
    '- alertdialog "Cannot upload resume"',
  ]);
  assert.equal(dialogOver('- dialog "Help"', `${FORM}\n- dialog "Help" [active]`), undefined);
  const nameless = ["- alertdialog:", "  - text: Read from your CV"];
  assert.deepEqual(dialogOver(nameless.join("\n"), `${FORM}\n- dialog [ref=e9]`), nameless);
});
