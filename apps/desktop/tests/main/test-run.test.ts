import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir, totalmem } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  activityCheck,
  boxesByFile,
  folderByFile,
  hideSystem,
  iconByFile,
  noticesByFile,
  powerByFile,
  memoryOf,
  signInLimit,
  undoLasts,
  systemsStandIn,
  testRun,
  hostOf,
} from "../../src/main/test-run.ts";
import { policyPath } from "../../src/main/managed-policy.ts";
import { requestable } from "../../src/main/posting-request.ts";
import { tempFolder } from "../temp-folder.ts";

const set = { APPLYCALM_BACKGROUND: "1", APPLYCALM_USER_DATA: "/tmp/applycalm-test" };
const LOCAL = " http://127.0.0.1:4173  http://localhost:4173 ";

void test("only a test build with its own folder can interrupt activity reads", () => {
  const data = tempFolder("activity");
  const env = { APPLYCALM_USER_DATA: data };
  mkdirSync(join(data, "workspace"));
  writeFileSync(join(data, "workspace", "fail-browser-activity"), "");
  assert.equal(activityCheck(testRun(env, false).userData), undefined);
  assert.equal(activityCheck(testRun({}, true).userData), undefined);
  const check = activityCheck(testRun(env, true).userData);
  assert.ok(check);
  assert.throws(check, /Browser activity unavailable/);
});

/** What a run reads, with the addresses of its first look. */
function readRun(...given: Parameters<typeof testRun>) {
  const run = testRun(...given);
  return { ...run, phoneAddresses: run.phoneAddresses?.() };
}

void test("a test build looks for the phones' addresses each time, and a person's never", () => {
  const changing: Record<string, string> = { APPLYCALM_PHONE_ADDRESSES: "127.0.0.1" };
  const { phoneAddresses } = testRun(changing, true);
  assert.deepEqual(phoneAddresses?.(), ["127.0.0.1"]);
  changing["APPLYCALM_PHONE_ADDRESSES"] = "127.0.0.1 100.64.0.9";
  assert.deepEqual(phoneAddresses?.(), ["127.0.0.1", "100.64.0.9"]);
  assert.equal(testRun(changing, false).phoneAddresses, undefined);
});

void test("a test build runs in the background and in the folder the test names", () => {
  const env = {
    ...set,
    APPLYCALM_PROVIDER_ROOT: "/tmp/applycalm-providers",
    APPLYCALM_LOCAL_SITES: LOCAL,
    APPLYCALM_POLICY_FILE: "/tmp/applycalm-policy.json",
  };
  assert.deepEqual(readRun(env, true), {
    background: true,
    userData: "/tmp/applycalm-test",
    fail: undefined,
    providerRoot: "/tmp/applycalm-providers",
    localSites: ["http://127.0.0.1:4173", "http://localhost:4173"],
    phoneAddresses: [],
    policyFile: "/tmp/applycalm-policy.json",
  });
});

void test("a person's build ignores the variables, even when another program set them", () => {
  assert.deepEqual(
    readRun(
      {
        ...set,
        APPLYCALM_FAIL: "start",
        APPLYCALM_PROVIDER_ROOT: "/x",
        APPLYCALM_LOCAL_SITES: LOCAL,
        APPLYCALM_PHONE_ADDRESSES: "127.0.0.1",
        APPLYCALM_POLICY_FILE: "/tmp/applycalm-policy.json",
      },
      false,
    ),
    {
      background: false,
      userData: undefined,
      fail: undefined,
      providerRoot: undefined,
      localSites: [],
      phoneAddresses: undefined,
      policyFile: policyPath(process.platform),
    },
  );
});

void test("a test build with no variable runs as a person's build does", () => {
  assert.deepEqual(readRun({}, true), {
    background: false,
    userData: undefined,
    fail: undefined,
    providerRoot: undefined,
    localSites: [],
    phoneAddresses: [],
    policyFile: undefined,
  });
  const empty = {
    APPLYCALM_USER_DATA: "",
    APPLYCALM_PROVIDER_ROOT: "",
    APPLYCALM_LOCAL_SITES: " ",
  };
  assert.deepEqual(readRun(empty, true), {
    background: false,
    userData: undefined,
    fail: undefined,
    providerRoot: undefined,
    localSites: [],
    phoneAddresses: [],
    policyFile: undefined,
  });
});

void test("a test build fails on cue as it starts, or at each move to another page", () => {
  assert.equal(testRun({ APPLYCALM_FAIL: "start" }, true).fail, "start");
  assert.equal(testRun({ APPLYCALM_FAIL: "moves" }, true).fail, "moves");
  assert.equal(testRun({ APPLYCALM_FAIL: "later" }, true).fail, undefined);
});

void test("a test build never asks a live system for a job list, and a person's build does", () => {
  const env = { APPLYCALM_JOB_SYSTEMS: "http://127.0.0.1:4173" };
  assert.equal(systemsStandIn(env, true), "http://127.0.0.1:4173");
  assert.equal(systemsStandIn({}, true), "http://127.0.0.1:1");
  assert.equal(requestable("http://127.0.0.1:1/boards-api.greenhouse.io/"), undefined);
  assert.equal(systemsStandIn(env, false), undefined);
});

void test("a hidden run writes what a box says, and answers it as the test does", async () => {
  const data = mkdtempSync(join(tmpdir(), "applycalm-boxes-"));
  const draw = boxesByFile(data);
  const asked = { message: "Send your application?", buttons: ["OK", "Cancel"], cancelId: 1 };
  try {
    const first = draw(asked);
    assert.equal(readFileSync(join(data, "box-asked"), "utf8"), asked.message);
    writeFileSync(join(data, "box-answer"), "0");
    assert.deepEqual(await first, { response: 0, checkboxChecked: false });
    // The next box waits for an answer of its own, and one whose page went takes Cancel.
    const gone = new AbortController();
    const second = draw({ ...asked, checkboxLabel: "No more of these", signal: gone.signal });
    const offered = `${asked.message}\nNo more of these`;
    assert.equal(readFileSync(join(data, "box-asked"), "utf8"), offered);
    gone.abort();
    assert.deepEqual(await second, { response: 1, checkboxChecked: false });
    // Return presses the default button, which is the first when the box names none.
    for (const defaultId of [1, undefined]) {
      const byReturn = draw(defaultId === undefined ? asked : { ...asked, defaultId });
      writeFileSync(join(data, "box-answer"), "return");
      assert.equal((await byReturn).response, defaultId ?? 0);
    }
  } finally {
    rmSync(data, { recursive: true, force: true });
  }
});

void test("a hidden run writes what the icon offers while it shows, and presses what the test names", async () => {
  const data = mkdtempSync(join(tmpdir(), "applycalm-icon-"));
  const shown = join(data, "app-icon");
  const words = { name: "ApplyCalm", open: "Open ApplyCalm", quit: "Quit ApplyCalm" };
  const pressed = Promise.withResolvers<string>();
  const presses = { open: () => pressed.resolve("open"), quit: () => pressed.resolve("quit") };
  try {
    const icon = iconByFile(data)(words, presses);
    assert.equal(readFileSync(shown, "utf8"), "Open ApplyCalm\nQuit ApplyCalm");
    writeFileSync(join(data, "icon-press"), "quit");
    assert.equal(await pressed.promise, "quit");
    assert.equal(existsSync(join(data, "icon-press")), false);
    icon.remove();
    assert.equal(existsSync(shown), false);
  } finally {
    rmSync(data, { recursive: true, force: true });
  }
});

void test("a hidden run writes down what it would open or copy, and fails to on cue", async () => {
  const data = mkdtempSync(join(tmpdir(), "applycalm-links-"));
  const parts = {
    dialog: {
      showMessageBox: boxesByFile(join(data, "elsewhere")),
      showOpenDialog: folderByFile(join(data, "elsewhere")),
    },
    shell: {
      openExternal: (link: string): Promise<void> => Promise.reject(new Error(link)),
      showItemInFolder: (path: string): void => assert.fail(path),
    },
    clipboard: { writeText: (text: string): Promise<void> => Promise.reject(new Error(text)) },
  };
  try {
    hideSystem(parts, data);
    await parts.shell.openExternal("https://vendor.example/one");
    await parts.shell.openExternal("https://vendor.example/two");
    const opened = "https://vendor.example/one\nhttps://vendor.example/two\n";
    assert.equal(readFileSync(join(data, "opened-links"), "utf8"), opened);
    writeFileSync(join(data, "no-browser"), "");
    await assert.rejects(parts.shell.openExternal("https://vendor.example/three"), /No browser/);
    assert.equal(readFileSync(join(data, "opened-links"), "utf8"), opened);
    parts.shell.showItemInFolder("/kept/workspace");
    assert.equal(readFileSync(join(data, "shown-files"), "utf8"), "/kept/workspace\n");
    await parts.clipboard.writeText("Lead with the map work.");
    assert.equal(readFileSync(join(data, "copied"), "utf8"), "Lead with the map work.");
    writeFileSync(join(data, "no-clipboard"), "");
    await assert.rejects(parts.clipboard.writeText("Not this"), /Nothing copied/);
    assert.equal(readFileSync(join(data, "copied"), "utf8"), "Lead with the map work.");
    const box = parts.dialog.showMessageBox({ message: "Send it?", signal: AbortSignal.abort() });
    assert.equal((await box).response, 0);
    writeFileSync(join(data, "chosen-folder"), "/chosen");
    const picked = await parts.dialog.showOpenDialog();
    assert.deepEqual(picked, { canceled: false, filePaths: ["/chosen"] });
  } finally {
    rmSync(data, { recursive: true, force: true });
  }
});

const about = (application?: number) => ({
  title: "A question",
  body: "Kestrel Maps",
  application,
});

void test("a hidden run writes what a notification says, and presses the one the test names", async () => {
  const data = mkdtempSync(join(tmpdir(), "applycalm-notices-"));
  const draw = noticesByFile(data);
  try {
    const pressed = new Promise<number>((resolve) => {
      draw(about(1), false, () => resolve(1)).close();
      const second = draw(about(2), true, () => {
        second.close();
        resolve(2);
      });
    });
    const lines = readFileSync(join(data, "notices.jsonl"), "utf8").trim().split("\n");
    const said = { title: "A question", body: "Kestrel Maps" };
    assert.deepEqual(
      lines.map((line): unknown => JSON.parse(line)),
      [
        { ...said, sound: false },
        { ...said, sound: true },
      ],
    );
    writeFileSync(join(data, "notice-press"), "2");
    assert.equal(await pressed, 2);
    const several = new Promise<void>((resolve) => {
      const banner = draw(about(), false, () => {
        banner.close();
        resolve();
      });
    });
    writeFileSync(join(data, "notice-press"), "several");
    await several;
  } finally {
    rmSync(data, { recursive: true, force: true });
  }
});

void test("only a test build shortens how long a sign-in may take", () => {
  assert.deepEqual(signInLimit({ APPLYCALM_SIGN_IN_MS: "1500" }, true), { limitMs: 1500 });
  assert.deepEqual(signInLimit({ APPLYCALM_SIGN_IN_MS: "1500" }, false), {});
  assert.deepEqual(signInLimit({ APPLYCALM_SIGN_IN_MS: "soon" }, true), {});
  assert.deepEqual(signInLimit({}, true), {});

  void test("only a test build takes the length of Undo's minute from a variable", () => {
    const given = { APPLYCALM_UNDO_MS: "1" };
    assert.deepEqual([undoLasts(given, true), undoLasts(given, false)], [1, undefined]);
    for (const env of [{}, { APPLYCALM_UNDO_MS: "soon" }])
      assert.equal(undoLasts(env, true), undefined);
  });
});

void test("a test's computer tells what the test wrote, and nothing before", () => {
  const folder = tempFolder("power");
  assert.deepEqual(powerByFile(folder), {});
  writeFileSync(join(folder, "power.json"), '{"locked":true,"lowPower":false}');
  assert.deepEqual(powerByFile(folder), { locked: true, lowPower: false });
  const looks = readFileSync(join(folder, "power-asked"), "utf8");
  assert.equal(looks, '{}\n{"locked":true,"lowPower":false}\n');
});

void test("only a test build plays a computer with other memory", () => {
  assert.equal(memoryOf({ APPLYCALM_MEMORY: "8000" }, true), 8000);
  assert.equal(memoryOf({ APPLYCALM_MEMORY: "8000" }, false), totalmem());
  assert.equal(memoryOf({ APPLYCALM_MEMORY: "much" }, true), totalmem());
  assert.equal(memoryOf({}, true), totalmem());
});

void test("a test build takes a made-up name for this computer, and a person's build its own", () => {
  const env = { APPLYCALM_COMPUTER_NAME: "Studio computer" };
  assert.equal(hostOf(env, true, "Desk-Two.local"), "Studio computer");
  assert.equal(hostOf({}, true, "Desk-Two.local"), "Desk-Two.local");
  assert.equal(hostOf(env, false, "Desk-Two.local"), "Desk-Two.local");
});
