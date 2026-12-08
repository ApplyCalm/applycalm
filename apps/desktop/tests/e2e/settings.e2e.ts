// The app that starts: its two switches, what each changes, and that both survive a restart.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import type { Page } from "playwright-core";
import type { ApplyCalmBridge } from "../../src/shared/bridge.ts";
import type { Settings } from "../../src/shared/settings.ts";
import {
  freshFolder,
  LIMIT,
  openSettings,
  type RunningApp,
  runSecondCopy,
  shown,
  startApp,
  watchFront,
  shownAt,
  shownWhen,
} from "./app.ts";

/** Starts the app and opens its Settings page, closing the app when that fails. */
async function startOnSettings(userData: string, settings?: Settings): Promise<RunningApp> {
  const app = await startApp(userData, settings);
  try {
    await openSettings(app.page);
  } catch (error) {
    await app.close();
    throw error;
  }
  return app;
}

const neverInFront = watchFront();

const radios = (page: Page, group: string) =>
  page.getByRole("radiogroup", { name: group }).getByRole("radio");

async function checkedNames(page: Page, group: string): Promise<string[]> {
  const names: string[] = [];
  for (const radio of await radios(page, group).all()) {
    if ((await radio.getAttribute("aria-checked")) === "true") names.push(await radio.innerText());
  }
  return names;
}

const ENGLISH: Settings = { language: "en", appearance: "system" };
const ENGLISH_LIGHT: Settings = { language: "en", appearance: "light" };

const prefersDark = (page: Page) =>
  page.evaluate(() => matchMedia("(prefers-color-scheme: dark)").matches);

void test(
  "the appearance control names light, dark and the system's, with one current",
  LIMIT,
  async () => {
    const app = await startOnSettings(freshFolder("appearance-names"), ENGLISH);
    try {
      const names = await radios(app.page, "Appearance").allInnerTexts();
      assert.deepEqual(names, ["Light", "Dark", "Follow the system"]);
      assert.deepEqual(await checkedNames(app.page, "Appearance"), ["Follow the system"]);
    } finally {
      await app.close();
    }
  },
);

void test("the browser's pages start on the app's own look, of three", LIMIT, async () => {
  const app = await startOnSettings(freshFolder("browser-look-names"), ENGLISH);
  try {
    const names = await radios(app.page, "Pages in the browser").allInnerTexts();
    assert.deepEqual(names, ["Light", "Dark", "Same as the app"]);
    assert.deepEqual(await checkedNames(app.page, "Pages in the browser"), ["Same as the app"]);
  } finally {
    await app.close();
  }
});

void test("a chosen appearance applies at once and survives a restart", LIMIT, async () => {
  const folder = freshFolder("appearance-restart");
  const first = await startOnSettings(folder, ENGLISH_LIGHT);
  try {
    const dark = radios(first.page, "Appearance").filter({ hasText: "Dark" });
    await dark.click();
    // The page turns dark a moment after the choice is saved, and is reviewed once it has.
    await shownWhen(first.page, () => matchMedia("(prefers-color-scheme: dark)").matches);
    // The choice shows as current only once the main process has saved it.
    await shown(dark.and(first.page.locator("[aria-checked=true]")));
  } finally {
    await first.close();
  }
  const saved: unknown = JSON.parse(readFileSync(join(folder, "settings.json"), "utf8"));
  assert.deepEqual(saved, { language: "en", appearance: "dark" });
  const second = await startOnSettings(folder);
  try {
    assert.deepEqual(await checkedNames(second.page, "Appearance"), ["Dark"]);
    assert.equal(await prefersDark(second.page), true);
  } finally {
    await second.close();
  }
});

void test("Arabic turns the page right to left, and survives a restart", LIMIT, async () => {
  const folder = freshFolder("language-restart");
  const first = await startOnSettings(folder, ENGLISH);
  try {
    await radios(first.page, "Language").filter({ hasText: "العربية" }).click();
    await shown(first.page.locator("html[dir=rtl][lang=ar]"));
  } finally {
    await first.close();
  }
  const second = await startOnSettings(folder);
  try {
    await shown(second.page.locator("html[dir=rtl][lang=ar]"));
    assert.deepEqual(await checkedNames(second.page, "اللغة"), ["العربية"]);
    assert.deepEqual(await radios(second.page, "المظهر").allInnerTexts(), [
      "فاتح",
      "داكن",
      "حسب النظام",
    ]);
  } finally {
    await second.close();
  }
});

void test("two choices made before the first is saved are both kept", LIMIT, async () => {
  const folder = freshFolder("two-choices");
  const app = await startOnSettings(folder, ENGLISH_LIGHT);
  try {
    // Both clicks land in one task, so the second comes before the first save returns.
    await app.page.evaluate(() => {
      // The Dark of the second group, the app's appearance: the browser's pages have one too.
      const appearance = document.querySelectorAll("[role=radiogroup]")[1];
      for (const radio of document.querySelectorAll<HTMLElement>("[role=radio]")) {
        const dark = radio.textContent === "Dark" && appearance?.contains(radio) === true;
        if (radio.textContent === "العربية" || dark) radio.click();
      }
    });
    // The second group's second choice is Dark in either language. It shows as current only
    // once the second save has returned.
    const dark = app.page.getByRole("radiogroup").nth(1).getByRole("radio").nth(1);
    await shown(dark.and(app.page.locator("[aria-checked=true]")));
  } finally {
    await app.close();
  }
  const saved: unknown = JSON.parse(readFileSync(join(folder, "settings.json"), "utf8"));
  assert.deepEqual(saved, { language: "ar", appearance: "dark" });
});

void test(
  "a second copy of the app on the same folder quits, and the first keeps running",
  LIMIT,
  async () => {
    const folder = freshFolder("second-copy");
    const app = await startOnSettings(folder, ENGLISH);
    try {
      assert.equal(await runSecondCopy(folder), 0);
      assert.deepEqual(await checkedNames(app.page, "Language"), ["English"]);
    } finally {
      await app.close();
    }
  },
);

// The bridge's calls. The compiler refuses a list that leaves one out, as #159 and #160 each did.
const CALLS: Record<keyof ApplyCalmBridge, true> = {
  addCodexAccount: true,
  addCvFiles: true,
  answerQuestion: true,
  answerSite: true,
  approveCv: true,
  cancelCodexSignIn: true,
  changeSettings: true,
  checkPosting: true,
  chooseCodexAccount: true,
  chooseCodexBinary: true,
  chooseCodexHome: true,
  chooseCv: true,
  chooseCvFiles: true,
  closeTab: true,
  confirmCodexProvider: true,
  confirmJobProvider: true,
  copyDiagnostics: true,
  cvSheet: true,
  dismissErrors: true,
  editSavedAnswer: true,
  exportWorkspace: true,
  findCvEntries: true,
  getCodexOverview: true,
  getCodexStatus: true,
  getErrors: true,
  getJob: true,
  getProfile: true,
  getProviders: true,
  getRecord: true,
  getSettings: true,
  getTabState: true,
  goBack: true,
  goForward: true,
  handBack: true,
  installProvider: true,
  listApplications: true,
  listConfirmedSites: true,
  listCvs: true,
  listSavedAnswers: true,
  listThreadStates: true,
  moveApplication: true,
  onErrorsChanged: true,
  onJobChanged: true,
  onTabState: true,
  openEmailDraft: true,
  openPage: true,
  openProviderGuide: true,
  pickJobAgent: true,
  pictureTab: true,
  placeBrowser: true,
  reload: true,
  removeCodexAccount: true,
  removeCvFile: true,
  removeFromProfile: true,
  removeSavedAnswer: true,
  renameCodexAccount: true,
  revokeConfirmedSite: true,
  saveCertification: true,
  saveContact: true,
  saveCvImport: true,
  saveEntry: true,
  saveJob: true,
  saveJobWork: true,
  saveStudy: true,
  saveTabJob: true,
  savedCv: true,
  searchApplications: true,
  sendHeldForm: true,
  sendJobMessage: true,
  setPinned: true,
  setSnoozed: true,
  setTabLook: true,
  showCvFile: true,
  showErrorLog: true,
  showTab: true,
  signInCodex: true,
  skipJob: true,
  startCvImport: true,
  startJob: true,
  stopCvImport: true,
  stopJob: true,
  takeControl: true,
  tryJobAgain: true,
};
/** Every call the preload gives the page, in the order of their names. */
const BRIDGE_CALLS = Object.keys(CALLS).toSorted();

void test("the page reaches no Node and only the calls the preload gives it", LIMIT, async () => {
  const app = await startOnSettings(freshFolder("isolation"), ENGLISH);
  try {
    const reach = await app.page.evaluate(() => ({
      require: typeof Reflect.get(globalThis, "require"),
      process: typeof Reflect.get(globalThis, "process"),
      bridge: Object.keys(window.applycalm).toSorted(),
    }));
    assert.deepEqual(reach, {
      require: "undefined",
      process: "undefined",
      bridge: BRIDGE_CALLS,
    });
  } finally {
    await app.close();
  }
});

void test("a file the app does not have is answered with 404", LIMIT, async () => {
  const app = await startOnSettings(freshFolder("missing-file"), ENGLISH);
  try {
    const status = await app.page.evaluate(async () => (await fetch("./missing.js")).status);
    assert.equal(status, 404);
  } finally {
    await app.close();
  }
});

void test(
  "a settings file the app cannot read is set aside, and the app still opens",
  LIMIT,
  async () => {
    const folder = freshFolder("damaged");
    writeFileSync(join(folder, "settings.json"), "{ not json");
    const app = await startOnSettings(folder);
    try {
      const setAside = join(folder, "settings.damaged.json");
      await shown(app.page.getByRole("status").filter({ hasText: setAside }));
      assert.equal(readFileSync(setAside, "utf8"), "{ not json");
    } finally {
      await app.close();
    }
  },
);

// Playwright sends each download to a folder of its own, so a download here never opens a dialog.
void test("a download the page starts is cancelled", LIMIT, async () => {
  const app = await startOnSettings(freshFolder("download"), ENGLISH);
  try {
    const download = app.page.waitForEvent("download");
    await app.page.evaluate(() => {
      const link = document.createElement("a");
      link.href = URL.createObjectURL(new Blob(["made-up text"]));
      link.download = "made-up.txt";
      link.click();
    });
    assert.equal(await (await download).failure(), "canceled");
  } finally {
    await app.close();
  }
});

// document.fonts.check answers true when no face matches at all, so the test loads each face.
void test(
  "the page draws its text in IBM Plex, Latin and Arabic, from the app's files",
  LIMIT,
  async () => {
    const app = await startOnSettings(freshFolder("fonts"), ENGLISH);
    try {
      const found = await app.page.evaluate(async () => {
        const latin = await document.fonts.load('14px "IBM Plex Sans"', "Apply");
        const arabic = await document.fonts.load('14px "IBM Plex Sans Arabic"', "اللغة");
        return {
          latin: latin.length,
          arabic: arabic.length,
          body: getComputedStyle(document.body).fontFamily.split(",")[0],
        };
      });
      assert.ok(found.latin > 0, "no IBM Plex Sans face for Latin text");
      assert.ok(found.arabic > 0, "no IBM Plex Sans Arabic face for Arabic text");
      assert.equal(found.body, '"IBM Plex Sans"');
    } finally {
      await app.close();
    }
  },
);

void test("the page can load its own address again", LIMIT, async () => {
  const app = await startOnSettings(freshFolder("own-address"), ENGLISH);
  try {
    await app.page.evaluate(() => location.assign("./index.html?again"));
    await shownAt(app.page, "applycalm://app/index.html?again");
    await shown(app.page.locator("[data-screen]"));
  } finally {
    await app.close();
  }
});

const LIVE_SETTINGS_CASES = [
  [
    "en",
    "Copy diagnostics",
    "Diagnostics copied.",
    "Confirmed employer sites",
    "Check again",
    "Codex path",
    "Save path",
    "Reset",
  ],
  [
    "ar",
    "نسخ معلومات التشخيص",
    "نُسخت معلومات التشخيص.",
    "مواقع أصحاب العمل المؤكَّدة",
    "افحص مرة أخرى",
    "مسار Codex",
    "حفظ المسار",
    "إعادة ضبط",
  ],
] as const;

void test(
  "live Settings shows the providers, saves a Codex path, and copies diagnostics in en and ar",
  LIMIT,
  async () => {
    for (const [
      language,
      copyLabel,
      copiedText,
      sitesHeading,
      testLabel,
      pathLabel,
      saveLabel,
      resetLabel,
    ] of LIVE_SETTINGS_CASES) {
      const folder = freshFolder(`settings-live-${language}`);
      const app = await startOnSettings(folder, { language, appearance: "light" });
      try {
        await shown(app.page.getByRole("heading", { name: sitesHeading }));
        await shown(app.page.getByRole("button", { name: testLabel }));
        await app.page.getByRole("textbox", { name: pathLabel }).fill("/nonexistent/made-up/codex");
        await app.page.getByRole("button", { name: saveLabel }).click();
        const resetButton = app.page.getByRole("button", { name: resetLabel });
        await shown(resetButton);
        const saved: unknown = JSON.parse(readFileSync(join(folder, "settings.json"), "utf8"));
        assert.deepEqual(saved, {
          language,
          appearance: "light",
          codexPath: "/nonexistent/made-up/codex",
        });
        await resetButton.click();
        const copyButton = app.page.getByRole("button", { name: copyLabel });
        await shown(copyButton);
        await copyButton.click();
        await shown(app.page.getByText(copiedText, { exact: true }));
      } finally {
        await app.close();
      }
    }
  },
);

void test(
  "the app opens wide enough to show the sidebar and Settings on launch",
  LIMIT,
  async () => {
    const app = await startApp(freshFolder("launch-width"), ENGLISH);
    try {
      const size = await app.page.evaluate(() => ({
        width: window.innerWidth,
        height: window.innerHeight,
      }));
      assert.ok(size.width >= 1200, `expected launch width >= 1200, got ${size.width}`);
      await shown(app.page.getByRole("link", { name: "Settings" }));
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
