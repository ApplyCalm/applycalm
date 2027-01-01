// The steps of the app's own update, with the site and the restart played by the test.
import assert from "node:assert/strict";
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { dailyLook, ownUpdate, type UpdateOptions } from "../../src/main/app-update.ts";
import { startMainI18n } from "../../src/main/main-i18n.ts";
import { updateAsk } from "../../src/main/update-ask.ts";
import { stallWatch } from "../../src/main/update-limits.ts";
import { updateNote } from "../../src/main/update-note.ts";
import { inAppImage, isInstalled, updaterOf, whoInstalls } from "../../src/main/update-place.ts";
import { parseAppUpdate, type UpdateStep } from "../../src/shared/app-update.ts";

let folder = "";
before(async () => {
  folder = await mkdtemp(join(tmpdir(), "applycalm-update-"));
});
after(() => rm(folder, { recursive: true, force: true }));

const AT = "2026-12-30T08:00:00.000Z";
let notes = 0;

/** Version 1.0.0 of the app, whose site and whose person say what the test sets. */
function app(over: Partial<UpdateOptions> = {}) {
  notes += 1;
  const played = {
    newest: async (): Promise<string | undefined> => "1.1.0",
    download: async (_told: (percent: number) => void): Promise<void> => undefined,
    agrees: true,
    left: 0,
    asked: 0,
  };
  const steps: UpdateStep[] = [];
  const note = updateNote(join(folder, `note-${notes}`));
  const update = ownUpdate({
    current: "1.0.0",
    installs: "app",
    engine: {
      newest: () => {
        played.asked += 1;
        return played.newest();
      },
      download: (told) => played.download(told),
    },
    note,
    now: () => new Date(AT),
    agreed: async () => played.agrees,
    leave: () => {
      played.left += 1;
    },
    // What the page hears has to fit through the schema of the bridge.
    changed: () => steps.push(parseAppUpdate(update.view()).step),
    ...over,
  });
  return { played, steps, note, update };
}
const fails = () => Promise.reject(new Error("made up"));

void test("a press finds a newer version, downloads it with its percent, and restarts into it", async () => {
  const { played, steps, note, update } = app();
  await update.check();
  played.download = async (told) => {
    for (const percent of [0, 40, 40, 100]) told(percent);
  };
  await update.download();
  await update.restart();
  const version = "1.1.0";
  assert.deepEqual(steps, [
    { kind: "checking" },
    { kind: "out", version },
    { kind: "downloading", version, percent: 0 },
    { kind: "downloading", version, percent: 0 },
    { kind: "downloading", version, percent: 40 },
    { kind: "downloading", version, percent: 100 },
    { kind: "ready", version },
    { kind: "installing", version },
  ]);
  assert.deepEqual([played.left, await note.take()], [1, version]);
});

void test("nothing is downloaded or installed without its press", async () => {
  const { played, update } = app();
  let downloads = 0;
  played.download = async () => void (downloads += 1);
  await update.download();
  await update.restart();
  assert.equal(await update.look(), true);
  assert.deepEqual(update.view().step, { kind: "out", version: "1.1.0" });
  await update.restart();
  assert.deepEqual([downloads, played.left], [0, 0]);
  await update.download();
  assert.equal(downloads, 1);
});

void test("no newer version says when it was asked, and no answer says so to who asked alone", async () => {
  const { played, steps, update } = app();
  played.newest = async () => undefined;
  await update.check();
  assert.deepEqual(update.view().step, { kind: "newest", at: AT });
  played.newest = fails;
  steps.length = 0;
  assert.equal(await update.look(), false);
  assert.deepEqual(steps, []);
  await update.check();
  assert.deepEqual(update.view().step, { kind: "unanswered" });
});

void test("a press while the app looks by itself shares its question", async () => {
  const { played, update } = app();
  const site = Promise.withResolvers<string | undefined>();
  played.newest = () => site.promise;
  const both = Promise.all([update.look(), update.check(), update.check()]);
  assert.deepEqual(update.view().step, { kind: "checking" });
  site.resolve("1.1.0");
  await both;
  assert.deepEqual([update.view().step, played.asked], [{ kind: "out", version: "1.1.0" }, 1]);
});

void test("a download that fails can be tried again, and stays told while the app looks", async () => {
  const { played, update } = app();
  await update.check();
  played.download = fails;
  await update.download();
  const failed = { kind: "out", version: "1.1.0", failed: "download" };
  assert.deepEqual(update.view().step, failed);
  await update.look();
  assert.deepEqual(update.view().step, failed);
  played.download = async () => undefined;
  await update.download();
  assert.deepEqual(update.view().step, { kind: "ready", version: "1.1.0" });
});

void test("a download brings the version that is the newest by then", async () => {
  const { played, update } = app();
  await update.check();
  played.newest = async () => "1.2.0";
  await update.download();
  assert.deepEqual(update.view().step, { kind: "ready", version: "1.2.0" });
  played.newest = async () => "1.3.0";
  await update.look();
  assert.deepEqual(update.view().step, { kind: "ready", version: "1.2.0" }, "what is ready stays");
});

void test("a no to the question keeps the app open with the version ready", async () => {
  const { played, note, update } = app();
  await update.check();
  await update.download();
  played.agrees = false;
  await update.restart();
  assert.deepEqual([played.left, await note.take()], [0, undefined]);
  assert.deepEqual(update.view().step, { kind: "ready", version: "1.1.0" });
});

void test("two presses of Restart ask and leave once", async () => {
  const asked: string[] = [];
  const { played, update } = app({
    agreed: async () => {
      asked.push("asked");
      return true;
    },
  });
  await update.check();
  await update.download();
  await Promise.all([update.restart(), update.restart()]);
  assert.deepEqual([asked.length, played.left], [1, 1]);
});

void test("a start says once that the version before it was not installed", async () => {
  const { note, update } = app();
  await note.keep("1.1.0");
  await update.started();
  assert.deepEqual(update.view().step, { kind: "out", version: "1.1.0", failed: "install" });
  assert.equal(await note.take(), undefined);
  const worked = app();
  await worked.note.keep("1.0.0");
  await worked.update.started();
  assert.deepEqual(worked.update.view().step, { kind: "idle" });
});

void test("a note that a crash cut short says nothing and goes", async () => {
  const file = join(folder, "cut");
  await writeFile(file, "1.");
  assert.equal(await updateNote(file).take(), undefined);
  assert.ok(!(await readdir(folder)).includes("cut"));
});

void test("a check without an answer keeps the version the app knows of, and one with it what failed", async () => {
  const { played, steps, update } = app();
  await update.check();
  played.download = fails;
  await update.download();
  const failed = { kind: "out", version: "1.1.0", failed: "download" };
  steps.length = 0;
  await update.check();
  played.newest = fails;
  await update.check();
  assert.deepEqual([update.view().step, steps], [failed, []]);
  played.newest = async () => "1.2.0";
  await update.check();
  assert.deepEqual(update.view().step, { kind: "out", version: "1.2.0" });
});

void test("a restart that cannot begin says that the version was not installed", async () => {
  const { played, update } = app({ agreed: fails });
  await update.check();
  await update.download();
  await update.restart();
  assert.deepEqual(update.view().step, { kind: "out", version: "1.1.0", failed: "install" });
  assert.equal(played.left, 0);
});

void test("a note of a version older than this one says nothing", async () => {
  const { note, update } = app({ current: "1.10.0" });
  await note.keep("1.9.0");
  await update.started();
  assert.deepEqual(update.view().step, { kind: "idle" });
});

void test("a request is given up a limit after its last piece, and not once it ended", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let stops = 0;
  const watch = stallWatch(60_000, () => {
    stops += 1;
  });
  t.mock.timers.tick(59_000);
  watch.moved();
  t.mock.timers.tick(59_000);
  assert.equal(stops, 0, "a piece came a second before the limit");
  t.mock.timers.tick(1_000);
  assert.equal(stops, 1);
  watch.moved();
  watch.end();
  t.mock.timers.tick(60_000);
  assert.equal(stops, 1, "it had ended");
});

void test("only a copy that runs out of its AppImage replaces it", () => {
  const env = { APPIMAGE: "/home/p/Editor.AppImage", APPDIR: "/tmp/.mount_Editor" };
  const inside = "/tmp/.mount_Editor/applycalm";
  assert.equal(inAppImage(env, inside), true);
  assert.equal(inAppImage(env, "/tmp/.mount_Editor2/applycalm"), false);
  assert.equal(inAppImage({ APPDIR: env.APPDIR }, inside), false);
  const linux = (execPath: string) => whoInstalls("app", { platform: "linux", env, execPath });
  assert.deepEqual([linux(inside), linux("/opt/ApplyCalm/applycalm")], ["app", "person"]);
  const emptied = { platform: "linux", env: { ...env, APPDIR: "" } } as const;
  assert.equal(whoInstalls("app", { ...emptied, execPath: "/opt/ApplyCalm/applycalm" }), "person");
  assert.equal(whoInstalls("app", { platform: "win32", env: {}, execPath: "" }), "app");
  assert.equal(whoInstalls("nobody", { platform: "linux", env, execPath: inside }), "nobody");
});

void test("each kind of copy looks with an updater that works for it", () => {
  const env = { APPIMAGE: "/home/person/ApplyCalm.AppImage", APPDIR: "/tmp/.mount_Apply" };
  const of = (platform: NodeJS.Platform, execPath: string) =>
    updaterOf({ platform, env, execPath });
  assert.equal(of("linux", "/tmp/.mount_Apply/applycalm"), "AppImageUpdater");
  assert.equal(of("linux", "/opt/ApplyCalm/applycalm"), "DebUpdater");
  assert.equal(of("darwin", "/Applications/ApplyCalm.app"), "MacUpdater");
  assert.equal(of("win32", "ApplyCalm.exe"), "NsisUpdater");
});

void test("a copy on Windows counts as installed only with its uninstaller beside it", async () => {
  const program = join(folder, "ApplyCalm.exe");
  await writeFile(program, "");
  assert.equal(isInstalled(program), false);
  await writeFile(join(folder, "Uninstall ApplyCalm.exe"), "");
  assert.equal(isInstalled(program), true);
});

void test("a copy the person updates finds a version and downloads none, and one of no installer asks nobody", async () => {
  const byHand = app({ installs: "person" });
  await byHand.update.check();
  await byHand.update.download();
  assert.deepEqual(byHand.update.view().step, { kind: "out", version: "1.1.0" });
  const none = app({ installs: "nobody" });
  await none.update.check();
  await none.update.look();
  assert.deepEqual([none.played.asked, none.update.view().step], [0, { kind: "idle" }]);
});

void test("the app looks once a day, and each hour while no answer comes or it may not", async () => {
  const did: string[] = [];
  const state = { answers: false, may: true };
  const hour = dailyLook(
    async () => {
      did.push("look");
      return state.answers;
    },
    () => state.may,
  );
  await hour();
  await hour();
  assert.equal(did.length, 2);
  state.may = false;
  await hour();
  assert.equal(did.length, 2);
  Object.assign(state, { may: true, answers: true });
  await hour();
  for (let passed = 1; passed < 24; passed += 1) await hour();
  assert.equal(did.length, 3);
  await hour();
  assert.equal(did.length, 4);
});

void test("the question names each thing a restart ends, in the person's language and digits", async () => {
  const [en, ar] = [await startMainI18n("en"), await startMainI18n("ar")];
  const nothing = { working: 0, looks: false, pages: 0, loses: undefined };
  assert.equal(updateAsk(en, { language: "en" }, nothing), undefined);
  const all = { working: 1, looks: true, pages: 3, loses: "review" } as const;
  const box = updateAsk(en, { language: "en" }, all);
  assert.match(
    box?.detail ?? "",
    /1 application\..+looking for jobs.+3 open pages.+your CVs isn’t saved/su,
  );
  assert.deepEqual([box?.defaultId, box?.cancelId], [0, 0]);
  const arabic = updateAsk(ar, { language: "ar", digits: "arab" }, { ...nothing, pages: 3 });
  assert.match(arabic?.detail ?? "", /^٣ صفحات/u);
});
