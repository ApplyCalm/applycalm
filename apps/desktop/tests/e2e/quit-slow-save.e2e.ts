// A quit whose save of a sign-in takes its time, as on a busy disk (Next 117). Chromium's network
// process keeps the cookies, so one that stands still saves none until it goes on. The app stays
// until it did, and the next start finds the person signed in.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts quit-slow-save
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT, type RunningApp, startApp, watchFront } from "./app.ts";
import { windowIsOpen } from "./crash-steps.ts";
import { messagesOf } from "./messages.ts";
import { newWorkspace, opens, siteTab } from "./profile-steps.ts";
import { until } from "./until.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});

const ACCOUNT = forms.pageUrl("account");
const TOKEN = "made-up-token";
// Windows has no signal that holds a process still, so the save is as quick as ever there.
const HOLDS = process.platform !== "win32";

/** Opens the site where the person has an account in a tab, and gives its page. */
async function site(app: RunningApp): Promise<Page> {
  await newWorkspace(app.page);
  await opens(app.page, messagesOf("en"), ACCOUNT);
  return siteTab(app, ACCOUNT);
}

/** The number of Chromium's network process in the app that shows `page`. */
async function networkProcess(page: Page): Promise<number> {
  const session = await page.context().browser()?.newBrowserCDPSession();
  assert.ok(session !== undefined);
  const { processInfo } = await session.send("SystemInfo.getProcessInfo");
  await session.detach();
  const [network, ...others] = processInfo.filter(({ type }) => type.includes("network"));
  assert.ok(network !== undefined && others.length === 0, JSON.stringify(processInfo));
  return network.id;
}

const codeOf = (error: unknown) =>
  error instanceof Error && "code" in error ? error.code : undefined;

/** Lets the process `id` go on. One that is gone by now has nothing to go on with. */
function goesOn(id: number): void {
  try {
    process.kill(id, "SIGCONT");
  } catch (error) {
    if (codeOf(error) !== "ESRCH") throw error;
  }
}

/** Whether the disk has what the site put in its page storage. */
function storageIsKept(userData: string): boolean {
  const profiles = join(userData, "Partitions");
  try {
    return readdirSync(profiles, { recursive: true, encoding: "utf8" })
      .filter((file) => file.includes("Local Storage") && file.endsWith(".log"))
      .some((file) => readFileSync(join(profiles, file), "latin1").includes(TOKEN));
  } catch (error) {
    // Chromium began another file between the two reads, so the next look finds that one.
    if (codeOf(error) === "ENOENT") return false;
    throw error;
  }
}

/** Quits `app` while its `network` process stands still, which goes on once the save has begun. */
async function quitsSlowly(app: RunningApp, userData: string, network: number): Promise<void> {
  process.kill(network, "SIGSTOP");
  const looks = async () => {
    try {
      // Nothing held this part of the save, so it shows that the save is under way.
      await until("page storage on the disk", () => storageIsKept(userData) || undefined);
      assert.equal(await windowIsOpen(userData), true, "the app left before the sign-in was saved");
    } finally {
      goesOn(network);
    }
  };
  await Promise.all([looks(), app.close()]);
}

/** Signs in to the site, keeps something in its page storage and quits at once. */
async function signsInAndQuits(userData: string): Promise<void> {
  const app = await startApp(userData, { language: "en", appearance: "light" });
  try {
    const page = await site(app);
    const network = await networkProcess(app.page);
    await page.evaluate((token) => {
      document.cookie = "session=made-up-session; max-age=3600";
      localStorage.setItem("token", token);
    }, TOKEN);
    if (HOLDS) await quitsSlowly(app, userData, network);
  } finally {
    await app.close();
  }
}

void test("a quit stays until a sign-in made just before it is saved", LIMIT, async () => {
  const userData = freshFolder("quit-slow-save");
  await signsInAndQuits(userData);
  const again = await startApp(userData);
  try {
    const back = await site(again);
    assert.equal(await back.locator("#state").textContent(), "Signed in");
    assert.equal(await back.evaluate(() => localStorage.getItem("token")), TOKEN);
  } finally {
    await again.close();
  }
});

void test("the app never came to the front while the tests ran", neverInFront);
