// What the end-to-end tests of the fit card and of tailoring share: two CVs imported through the
// page's own bridge, the fit turn that proposes one of them, and the person's way to its card.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Locator, Page } from "playwright-core";
import { plantOpenCode } from "../../../../packages/harness-bridge/tests/opencode/installation.ts";
import { pickAgent } from "./agent-menu.ts";
import {
  providerRootOf,
  fakeHarnessFile,
  freshFolder,
  type RunningApp,
  shown,
  startApp,
  STEP_MS,
} from "./app.ts";
import { firstTurnCalls, send, siteCard } from "./job-steps.ts";
import type { Say } from "./messages.ts";
import { usualAgent } from "./usual-agent.ts";

// Made-up CVs only (AGENTS.md, rule 8), the CV engine's own test file under two names.
const packages = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..", "packages");
const CV_PDF = [...readFileSync(join(packages, "resume-engine", "tests", "fixtures", "cv.pdf"))];
const MAPS = "maps.pdf";
const SUPPORT = "support.pdf";
const contact = {
  fullName: "Rana Example",
  email: "rana@example.com",
  phone: null,
  location: null,
};
/** The one job both CVs show, in each CV language, as the profile keeps it. */
export const LUMEN = {
  en: {
    org: "Lumen Atlas",
    title: "Frontend engineer",
    line: "Built the map renderer couriers use in 12 cities.",
  },
  ar: {
    org: "أطلس لومن",
    title: "مهندسة واجهات",
    line: "بنيت محرك الخرائط الذي يستخدمه السعاة في 12 مدينة.",
  },
};

/**
 * What the import's agent hands back: a CV in `language` for each file, both showing one job,
 * at `org`, whose lines are its one line and then `more`. Support came from the file `support`.
 */
const imported = (
  language: "en" | "ar",
  more: readonly string[],
  org: string,
  support: string,
) => ({
  cvs: [
    [MAPS, "Maps", "Map front-end engineer"],
    [support, "Support", "Support engineer"],
  ].map(([cvFile, name, title]) => ({
    file: cvFile,
    language,
    name,
    title,
    summary: "",
    contact: { ...contact, links: [] },
    entryIds: ["lumen"],
  })),
  entries: [
    {
      id: "lumen",
      type: "role",
      org,
      title: LUMEN[language].title,
      startDate: "2021-03",
      endDate: null,
      bullets: [LUMEN[language].line, ...more],
      skills: ["TypeScript", "WebGL"],
      files: [MAPS, support],
    },
  ],
});
export const REASONS = ["It leads with the support work this job asks for"];
/** The import, whose CVs are in `language`. */
export const importTurn = (
  language: "en" | "ar",
  more: readonly string[] = [],
  org = LUMEN[language].org,
  support = SUPPORT,
) => ({
  calls: [{ name: "ac_profile_import_propose", arguments: imported(language, more, org, support) }],
});
export const IMPORT_TURN = importTurn("en");
/** What the fit turn says of the person's fit for the job. */
export const STRENGTH = "Five years of front-end work";
export const FIT = { strengths: [STRENGTH], gaps: [] };
/** The fit turn, which proposes Support, the second CV. */
export const FIT_TURN = {
  calls: [
    { name: "ac_resume_list", arguments: {} },
    { name: "ac_resume_propose", arguments: { cv: 2, reasons: REASONS, fit: FIT } },
  ],
};

// The template test restarts the app between importing the CVs and opening the job.
export function firstBulletTurns(form: string, text: string) {
  const patch = { kind: "rewrite_bullet", entry: 1, bullet: 0, text, cites: [1] };
  return [
    { calls: firstTurnCalls(form) },
    FIT_TURN,
    { calls: [{ name: "ac_resume_propose_diff", arguments: { patches: [patch] } }] },
    { calls: [] },
  ];
}

/** The app in `language`, whose fake harness runs `turns` in order, the last one again. */
export async function appWith(
  name: string,
  language: "en" | "ar",
  turns: readonly object[],
  appearance: "light" | "dark" = "light",
): Promise<RunningApp & { readonly userData: string }> {
  const userData = freshFolder(name);
  writeFileSync(fakeHarnessFile(userData), `${JSON.stringify({ turns })}\n`);
  return { ...(await startApp(userData, { language, appearance })), userData };
}

// Playwright's screenshot resets the emulated window size before taking the picture.
export async function attachmentShot(page: Page, path: string) {
  const session = await page.context().newCDPSession(page);
  try {
    const { data } = await session.send("Page.captureScreenshot", { format: "png" });
    writeFileSync(path, Buffer.from(data, "base64"));
  } finally {
    await session.detach();
  }
}

/** Fails unless the person sees what a new card asks from its start. */
export async function assertFromStart(card: Locator) {
  const seen = await card.evaluate((article) => {
    const pane = article.closest('[data-part="feed"]')?.getBoundingClientRect();
    const [heading, asked] = [article.querySelector("h2"), article.querySelector("h2 ~ *")];
    if (!pane || !heading || !asked) return "no card in the feed";
    if (heading.getBoundingClientRect().top < pane.top - 1) return "the heading is above the feed";
    // The label of the first part, and a line under it.
    const start = asked.getBoundingClientRect().top + 48;
    return start > pane.bottom ? "the request is below the feed" : "from its start";
  });
  assert.equal(seen, "from its start");
}

/**
 * Imports the two CVs through the page's own bridge, as CV import's Save keeps them, Support from
 * the file `support`.
 */
export async function importCvs(page: Page, support = SUPPORT): Promise<void> {
  const saved = await page.evaluate(
    async ({ maps, support: file, bytes, to }) => {
      await window.applycalm.startCvImport("files");
      const { id } = await window.applycalm.openCvImport(null);
      await window.applycalm.addCvFiles(
        id,
        [maps, file].map((name) => ({ name, bytes: new Uint8Array(bytes) })),
      );
      await window.applycalm.findCvEntries(to);
      return window.applycalm.saveCvImport({
        cvs: [
          { file: maps, name: "Maps", title: "Map front-end engineer" },
          { file, name: "Support", title: "Support engineer" },
        ],
        contact: {},
        keep: ["lumen"],
      });
    },
    { maps: MAPS, support, bytes: CV_PDF, to: await usualAgent(page) },
  );
  assert.deepEqual(saved, { kind: "saved", cvs: [1, 2], leftOut: [] });
  // The turns' scripts name Support, and the job both show, by the ids the workspace gives them.
  const cvs = await page.evaluate(() => window.applycalm.listCvs());
  assert.deepEqual(
    Object.fromEntries(cvs.map((cv) => [cv.name, [cv.id, cv.entries.map((entry) => entry.id)]])),
    { Maps: ["1", ["1"]], Support: ["2", ["1"]] },
  );
}

/** Adds the two CVs' files to the import on show and has the agent read them. */
export const addCvFiles = async (page: Page): Promise<void> =>
  page.evaluate(
    async ({ names, bytes, to }) => {
      const { id } = await window.applycalm.openCvImport(null);
      const files = names.map((name) => ({ name, bytes: new Uint8Array(bytes) }));
      await window.applycalm.addCvFiles(id, files);
      await window.applycalm.findCvEntries(to);
    },
    { names: [MAPS, SUPPORT], bytes: CV_PDF, to: await usualAgent(page) },
  );

/** Waits for the fit card the fit turn shows. */
export async function fitCard(page: Page, say: Say) {
  const card = page.locator("article").filter({ hasText: say("fit.title") });
  await shown(card.getByText(REASONS[0] ?? ""), { timeout: STEP_MS });
  return card;
}

/** The job link the person sends, and the form its first turn asks about. */
export interface JobPages {
  readonly link: string;
  readonly form: string;
}

/** Sends the job link, confirms the form's site, and waits for the fit card the next turn shows. */
export async function toFitCard(page: Page, say: Say, { link, form }: JobPages) {
  await send(page, say, link);
  await (
    await siteCard(page, say, form)
  )
    .getByRole("button", { name: say("site.confirm") })
    .click();
  return fitCard(page, say);
}

/** Picks OpenCode for the open application, once it is in the agent menu. */
export async function changeAgent(page: Page, say: Say, folder: string) {
  const bin = join(providerRootOf(folder), "bin");
  plantOpenCode(bin);
  writeFileSync(join(bin, "connected"), "");
  await page.goto("applycalm://app/index.html#settings/opencode");
  const source = page.locator("[data-part=opencode-source]");
  await shown(source, { timeout: STEP_MS });
  await source.click();
  await page
    .getByRole("option")
    .filter({ hasText: say("settings.providers.openCode.direct") })
    .click();
  await shown(page.locator("[data-part=menu-models]"), { timeout: STEP_MS });
  await page.getByRole("button", { name: say("settings.providers.keep") }).click();
  const settings = page.getByRole("dialog", {
    name: say("frame.settings"),
    exact: true,
    includeHidden: true,
  });
  await shown(settings.getByRole("button", { name: say("settings.providers.unkeep") }));
  await page.keyboard.press("Escape");
  await shown(settings, { state: "detached" });
  await pickAgent(page, "openai/sample");
}
