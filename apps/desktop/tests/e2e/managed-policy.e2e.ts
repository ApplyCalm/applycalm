// An organisation's settings file, in the real app (ARCHITECTURE §4.4): the agent neither opens a
// page of its sites nor asks to fill a form there, the person still opens them, Settings says who
// set it, and a file the app can't use stops the start. Made-up data only (AGENTS.md, rule 8).
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts managed-policy
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { startedSites, startFormServer } from "../forms/server.ts";
import { exitCodeOf, freshFolder, LIMIT, shown, startApp, STEP_MS, watchFront } from "./app.ts";
import { findHere, openList, savePerson, scriptTurns, SITE } from "./find-jobs-steps.ts";
import { attachmentShot } from "./fit-steps.ts";
import { untilEnded } from "./fill-steps.ts";
import { firstTurnCalls, heard, send } from "./job-steps.ts";
import { reviewed } from "./managed-steps.ts";
import { messagesOf } from "./messages.ts";
import { shownWhen } from "./shown.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());
const shots = join(import.meta.dirname, "../../dist/e2e/managed-policy");
mkdirSync(shots, { recursive: true });

const FORM = forms.pageUrl("greenhouse");
// The job is on a site the file does not name, which sends the tab on to one that it does.
const LINK = `${new URL(FORM).origin.replace("127.0.0.1", SITE)}/to-employer/greenhouse`;
startedSites.push(new URL(LINK).origin);

const NAMES = { en: "Harbour University Career Service", ar: "مركز التوظيف في جامعة المرفأ" };
// More than Settings shows before "Show all".
const MANY = Array.from({ length: 24 }, (_, at) => `branch-${at + 1}.example.org`);
const MORE = { en: ["portal.harbour-university.example"], ar: MANY };
const HELP = "https://careers.harbour-university.example/help";

const BY_HAND = {
  name: "ac_route_propose",
  arguments: { kind: "board_only", url: FORM, evidence: "The person fills that form themselves." },
};

function policyIn(userData: string, policy: unknown): string {
  const file = join(userData, "policy.json");
  writeFileSync(file, typeof policy === "string" ? policy : JSON.stringify(policy));
  return file;
}

for (const [language, appearance] of [
  ["en", "light"],
  ["ar", "dark"],
] as const) {
  void test(
    `in ${language}, the agent stays off the sites of an organisation's file, and Settings names them`,
    LIMIT,
    async () => {
      const say = messagesOf(language);
      const userData = freshFolder(`managed-policy-${language}`);
      scriptTurns(userData, [{ calls: [...firstTurnCalls(FORM), BY_HAND] }]);
      const file = policyIn(userData, {
        schemaVersion: 1,
        organization: NAMES[language],
        supportUrl: HELP,
        limits: {
          sites: ["127.0.0.1", "talent.example.org", ...MORE[language]],
          playbooks: [reviewed("greenhouse"), { id: "lever", sha256: "0".repeat(64) }],
        },
      });
      const before = forms.requests.length;
      const asked = () => forms.requests.slice(before).map((request) => request.path);
      const app = await startApp(
        userData,
        { language, appearance },
        { APPLYCALM_POLICY_FILE: file, siteHere: SITE },
      );
      const { page } = app;
      try {
        await send(page, say, LINK);
        await untilEnded(page, "ended");
        const [opened] = heard(userData, "ac_browser_navigate");
        const [route, byHand] = heard(userData, "ac_route_propose");
        const [site] = heard(userData, "ac_site_confirm");
        for (const reply of [opened, route, site])
          assert.match(JSON.stringify(reply), /keeps you off that site.*"isError":true/);
        assert.match(JSON.stringify(byHand), /"isError":false/);
        assert.ok(asked().includes("/to-employer/greenhouse"));
        assert.ok(!asked().includes("/greenhouse"), "the kept-off site was asked for its page");

        // The person opens the site as any other, and its list goes to no agent.
        await savePerson(page, language);
        await page.goto("applycalm://app/index.html#find/new");
        await openList(page, say, forms.pageUrl("jobs-en"));
        assert.ok(asked().includes("/jobs-en"));
        await findHere(page, say).click();
        await shown(page.getByText(say("findJobs.here.keptOff")), { timeout: STEP_MS });
        await attachmentShot(page, join(shots, `${language}-${appearance}-find.png`));

        await seesSites(page, language, join(shots, `${language}-${appearance}-settings.png`));
        const links = join(userData, "opened-links");
        await assertOpened(links);
      } finally {
        await app.close();
      }
    },
  );
}

const partInView = () => {
  const box = document.querySelector("[data-part=managed-policy]")?.getBoundingClientRect();
  return box !== undefined && box.top >= 0 && box.bottom <= innerHeight;
};

/** Follows the link of the refusal to the organisation's part of Settings, and presses its help. */
async function seesSites(page: Page, language: "en" | "ar", picture: string) {
  const say = messagesOf(language);
  await page.getByRole("link", { name: say("findJobs.here.keptOffSites") }).click();
  const part = page.locator("[data-part=managed-policy]");
  await shown(part.getByRole("heading", { name: NAMES[language], exact: true }));
  await shownWhen(page, partInView, {}, { timeout: STEP_MS });
  await attachmentShot(page, picture);
  if (language === "ar") {
    // The last by name stands behind the press, as Settings shows twenty first.
    assert.equal(await part.getByText("talent.example.org", { exact: true }).count(), 0);
    await part.getByRole("button", { name: /26/u }).click();
  }
  await shown(part.getByText("talent.example.org", { exact: true }));
  for (const [words, name] of [
    ["settings.policy.guidesUsed", "Greenhouse"],
    ["settings.policy.guidesChanged", "Lever"],
    ["settings.policy.guidesOff", "Workday"],
  ] as const) {
    const group = part
      .locator("dl > div")
      .filter({ has: page.getByText(say(words), { exact: true }) });
    await shown(group.getByText(name, { exact: true }));
  }
  await part.getByRole("button", { name: say("settings.policy.help") }).click();
}

/** Waits until the hidden run wrote down that it would open the organisation's page. */
async function assertOpened(file: string) {
  const deadline = Date.now() + STEP_MS;
  while (!existsSync(file)) {
    if (Date.now() > deadline) throw new Error("The page for help was not opened");
    await new Promise<void>((done) => setImmediate(done));
  }
  assert.equal(readFileSync(file, "utf8"), `${HELP}\n`);
}

void test(
  "a file the app can't use stops the start before the workspace is made, and the log names it",
  LIMIT,
  async () => {
    const userData = freshFolder("managed-policy-broken");
    const file = policyIn(userData, "{");
    assert.equal(await exitCodeOf(userData, { APPLYCALM_POLICY_FILE: file }), 1);
    const logged = readFileSync(join(userData, "logs", "errors.log"), "utf8");
    assert.ok(logged.includes(`The organisation's settings file can't be used: ${file}`), logged);
    assert.equal(existsSync(join(userData, "workspace")), false);
    neverInFront();
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
