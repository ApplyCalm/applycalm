// What the app says before it ends or goes on without its window: the box of a quit that loses
// work, and the one of a close (docs/ARCHITECTURE.md §8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { closeWords } from "../../src/main/close-words.ts";
import { startMainI18n } from "../../src/main/main-i18n.ts";
import { quitBox } from "../../src/main/quit-box.ts";

const [en, ar] = [await startMainI18n("en"), await startMainI18n("ar")];

void test("a quit names the open forms and the import it loses, and Return keeps the app open", () => {
  const box = quitBox(en, { language: "en" }, { forms: 3, loses: undefined });
  assert.equal(box.message, "Quit ApplyCalm with forms still open?");
  assert.match(box.detail ?? "", /^3 open pages may hold forms.+is lost\.$/su);
  assert.deepEqual(box.buttons, ["Keep ApplyCalm open", "Quit ApplyCalm"]);
  assert.deepEqual([box.defaultId, box.cancelId], [0, 0]);
  const both = quitBox(en, { language: "en" }, { forms: 1, loses: "review" });
  assert.match(both.detail ?? "", /^1 open page .+\n\n.+your CVs isn’t saved/su);
  assert.equal(both.buttons?.[0], "Keep ApplyCalm open", "one button keeps both");
  const arabic = quitBox(ar, { language: "ar", digits: "arab" }, { forms: 3, loses: undefined });
  assert.match(arabic.detail ?? "", /٣ صفحات/u);
});

void test("a quit that loses an import alone speaks of nothing else", () => {
  const review = quitBox(en, { language: "en" }, { forms: 0, loses: "review" });
  assert.equal(review.message, "Quit and lose your CV import?");
  assert.equal(review.buttons?.[0], "Keep my review");
  const reading = quitBox(en, { language: "en" }, { forms: 0, loses: "reading" });
  assert.match(reading.detail ?? "", /^The AI is still reading/u);
  assert.equal(reading.buttons?.[0], "Keep ApplyCalm open");
});

const says = (phones: boolean, chosen: boolean, platform: NodeJS.Platform) =>
  closeWords(en, { phones, chosen }, platform);

void test("a close says why the app goes on, where its icon is and how to make a close quit", () => {
  const own = says(false, true, "darwin");
  assert.equal(own.message, "ApplyCalm keeps running");
  assert.match(own.detail, /can go to sleep.+Dock.+“Keep running with the window closed”/su);
  assert.doesNotMatch(own.detail, /[Pp]hone/u);
  const phones = says(true, false, "win32");
  assert.equal(phones.message, "ApplyCalm keeps running for your other devices");
  assert.match(phones.detail, /stays awake.+taskbar.+turn off Phone access in Settings/su);
  assert.match(
    says(true, true, "linux").detail,
    /edge of your screen.+Phone access and “Keep running/su,
  );
});
