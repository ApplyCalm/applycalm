// Electron's main process. Opens one window with one embedded WebContentsView
// tab, connects Playwright to the tab through the relay, then runs rounds of:
// load the form, take an accessibility snapshot, act on the refs it gives, and
// check what the servers received. Writes runs/electron/result.json.
//   electron main.ts <rounds>
import { createHash } from "node:crypto";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { app, BrowserWindow, WebContentsView } from "electron";
import { chromium, type Page } from "playwright-core";
import { makeRelay, type Relay } from "./relay.ts";
import { startSites, type Sites } from "./site.ts";

const here = dirname(fileURLToPath(import.meta.url));
const runDir = join(here, "runs", "electron");
rmSync(runDir, { recursive: true, force: true });
mkdirSync(join(runDir, "files"), { recursive: true });
// Electron writes its profile under ~/Library by default. Keep it in this folder.
app.setPath("userData", join(runDir, "userdata"));
// The owner types on this machine during a run, so the window shows without
// taking the focus. Set before ready, the accessory policy keeps the app from
// becoming the active app on macOS.
if (process.platform === "darwin") app.setActivationPolicy("accessory");

const rounds = Number(process.argv.at(-1));
const countries = ["Egypt", "Jordan", "Morocco"];
const cvPath = join(runDir, "files", "cv-test-person.pdf");
const cvBytes = Buffer.from("%PDF-1.4\n% A made-up CV for the Electron snapshot spike.\n");
writeFileSync(cvPath, cvBytes);
const cvSha256 = createHash("sha256").update(cvBytes).digest("hex");
const playwrightVersion: string = createRequire(import.meta.url)(
  "playwright-core/package.json",
).version;

type Round = {
  round: number;
  ok: boolean;
  snapshotMs?: number;
  snapshotChars?: number;
  actMs?: number;
  problems: string[];
};

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// What an agent does with a snapshot: find the line for an element and use its ref.
function refOf(snapshot: string, role: string, name: string): string {
  const line = new RegExp(`- ${role} "${escapeRegExp(name)}"[^\\n]*?\\[ref=([a-z0-9]+)\\]`);
  const ref = line.exec(snapshot)?.[1];
  if (ref === undefined) throw new Error(`No ref for ${role} "${name}" in the snapshot`);
  return ref;
}

async function waitFor(check: () => boolean, ms: number) {
  const end = Date.now() + ms;
  while (!check() && Date.now() < end) await new Promise((resolve) => setTimeout(resolve, 25));
  return check();
}

async function runRound(page: Page, sites: Sites, round: number, formUrl: string): Promise<Round> {
  const result: Round = { round, ok: false, problems: [] };
  const want = {
    name: `Test Person ${round}`,
    email: `test.person.${round}@example.com`,
    country: countries[round % countries.length] ?? "Egypt",
    years: String((round % 15) + 1),
  };
  await page.goto(formUrl, { waitUntil: "load" });

  const snapStart = performance.now();
  const snapshot = await page.ariaSnapshot({ mode: "ai" });
  result.snapshotMs = Math.round(performance.now() - snapStart);
  result.snapshotChars = snapshot.length;
  if (round === 1) writeFileSync(join(runDir, "snapshot-round-1.yaml"), snapshot);

  // A round that failed earlier may have submitted nothing, so count from here.
  const answerAt = sites.answers.length;
  const applicationAt = sites.applications.length;
  const actStart = performance.now();
  await page.getByRef(refOf(snapshot, "textbox", "Full name")).fill(want.name);
  await page.getByRef(refOf(snapshot, "textbox", "Email")).fill(want.email);
  await page.getByRef(refOf(snapshot, "combobox", "Country")).selectOption(want.country);
  await page.getByRef(refOf(snapshot, "button", "CV")).setInputFiles(cvPath);
  await page.getByRef(refOf(snapshot, "checkbox", "I agree to the privacy notice")).check();
  await page.getByRef(refOf(snapshot, "textbox", "Years of testing experience")).fill(want.years);
  await page.getByRef(refOf(snapshot, "button", "Save answer")).click();
  await page.getByRef(refOf(snapshot, "button", "Continue")).click();
  const answered = await waitFor(() => sites.answers.length > answerAt, 5000);
  const applied = await waitFor(() => sites.applications.length > applicationAt, 5000);
  result.actMs = Math.round(performance.now() - actStart);

  const got = sites.applications[applicationAt];
  if (!applied || got === undefined)
    result.problems.push("The form server received no application");
  else {
    if (got.name !== want.name) result.problems.push(`name: ${got.name}`);
    if (got.email !== want.email) result.problems.push(`email: ${got.email}`);
    if (got.country !== want.country) result.problems.push(`country: ${got.country}`);
    if (got.consent !== "yes") result.problems.push(`consent: ${got.consent}`);
    if (got.cvName !== "cv-test-person.pdf") result.problems.push(`cv name: ${got.cvName}`);
    if (got.cvSha256 !== cvSha256) result.problems.push(`cv bytes: ${got.cvBytes}`);
  }
  if (!answered) result.problems.push("The question server received no answer");
  else if (sites.answers[answerAt] !== want.years) {
    result.problems.push(`years: ${sites.answers[answerAt]}`);
  }
  result.ok = result.problems.length === 0;
  return result;
}

async function main() {
  const report: Record<string, unknown> = {
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node,
    playwright: playwrightVersion,
    view: "WebContentsView",
    window: "shown, inactive",
  };
  let relay: Relay | undefined;
  let failed = true;
  const sites = await startSites();
  try {
    const window = new BrowserWindow({
      width: 1000,
      height: 820,
      show: false,
      title: "ApplyCalm spike",
    });
    window.showInactive();
    const view = new WebContentsView({
      webPreferences: {
        partition: "persist:applycalm-spike",
        sandbox: true,
        contextIsolation: true,
      },
    });
    window.contentView.addChildView(view);
    view.setBounds({ x: 0, y: 0, width: 1000, height: 820 });
    // Connect after the first load ends; T3 Code saw Playwright hang when it connected mid-load.
    await view.webContents.loadURL(sites.formUrl);

    relay = await makeRelay(view.webContents);
    const connectStart = performance.now();
    const browser = await chromium.connectOverCDP(relay, {
      artifactsDir: join(runDir, "artifacts"),
      timeout: 15_000,
    });
    report["connectMs"] = Math.round(performance.now() - connectStart);
    const pages = browser.contexts().flatMap((context) => context.pages());
    report["pagesSeen"] = pages.length;
    const page = pages[0];
    if (page === undefined) throw new Error("Playwright saw no page through the relay");
    page.setDefaultTimeout(10_000);

    const results: Round[] = [];
    for (let round = 1; round <= rounds; round++) {
      try {
        results.push(await runRound(page, sites, round, sites.formUrl));
      } catch (cause) {
        results.push({
          round,
          ok: false,
          problems: [cause instanceof Error ? cause.message : String(cause)],
        });
      }
    }
    report["rounds"] = results;
    report["passed"] = results.filter((r) => r.ok).length;
    report["failed"] = results.filter((r) => !r.ok).length;
    report["applicationsReceived"] = sites.applications.length;
    report["answersReceived"] = sites.answers.length;
    // Each round reads one record per server, so only the totals show a duplicate.
    failed =
      results.some((r) => !r.ok) ||
      results.length !== rounds ||
      sites.applications.length !== rounds ||
      sites.answers.length !== rounds;
    await browser.close();
  } catch (cause) {
    failed = true;
    report["error"] = cause instanceof Error ? (cause.stack ?? cause.message) : String(cause);
  } finally {
    report["relay"] = relay?.stats;
    writeFileSync(join(runDir, "result.json"), `${JSON.stringify(report, null, 2)}\n`);
    await sites.close();
  }
  return failed;
}

// A top-level await of whenReady() hangs an ES module main file, so chain it.
void app
  .whenReady()
  .then(main)
  .then(
    (failed) => app.exit(failed ? 1 : 0),
    (cause: unknown) => {
      console.error(cause);
      app.exit(1);
    },
  );
// The launcher has its own timeout. This one ends a run whose Playwright call never returns.
setTimeout(() => {
  console.error("main.ts: no result after 150 s");
  app.exit(2);
}, 150_000).unref();
