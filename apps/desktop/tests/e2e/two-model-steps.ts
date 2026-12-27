// What the end-to-end tests of "Tailor with two models" share: made-up data whole in each language,
// the turns that make two versions of one CV, and the person's steps between them.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Page } from "playwright-core";
import { ACCOUNTS } from "../../src/renderer/preview/data/providers.ts";
import { appearIn } from "./appear.ts";
import { freshFolder, type RunningApp, setPageSize, shown, shownWhen, STEP_MS } from "./app.ts";
import { tabPage } from "./fill-steps.ts";
import { connected } from "./helper-steps.ts";
import { firstTurnCalls, send, siteCard } from "./job-steps.ts";
import type { Say } from "./messages.ts";
import type { StartOptions } from "./start-options.ts";
import { usualAgent } from "./usual-agent.ts";

export type Language = "en" | "ar";
const [work] = ACCOUNTS;
if (work === undefined) throw new Error("The preview has no Work account");
export const WORK = work;

// Made-up data only (AGENTS.md, rule 8).
export const WORDS = {
  en: {
    company: "Orchard Lane",
    role: "Garden Planner Engineer",
    description: "We make planning software for community gardens.",
    evidence: "Orchard Lane's careers page frames this form.",
    reason: "It leads with the support work this job asks for",
    strength: "Five years of front-end work",
    person: "Rana Example",
    cvs: ["Maps", "Support"],
    titles: ["Map front-end engineer", "Support engineer"],
    org: "Lumen Atlas",
    title: "Frontend engineer",
    lines: [
      "Built the map renderer couriers use in 12 cities.",
      "Answered setup questions from the gardens that use the maps.",
      "Wrote the release notes for each version of the maps.",
    ],
    summary: "Support engineer who turns garden maps into clear answers.",
    rewritten: "Built the map renderer that couriers and gardeners use in 12 cities.",
    otherSummary: "Map engineer who writes the guides gardeners keep.",
    added: "Kept the setup guides up to date with each version of the maps.",
    revised: "Map engineer who writes short guides for gardeners.",
    comment: "Shorter, please.",
    more: "Fixed a drawing fault in version",
  },
  ar: {
    company: "بستان النور",
    role: "مهندس تخطيط الحدائق",
    description: "نصنع برامج لتخطيط الحدائق المجتمعية.",
    evidence: "تعرض صفحة الوظائف لدى بستان النور هذا النموذج.",
    reason: "تبدأ بأعمال الدعم التي تطلبها هذه الوظيفة",
    strength: "خمس سنوات من العمل على الواجهات",
    person: "رنا مثال",
    cvs: ["الخرائط", "الدعم"],
    titles: ["مهندسة واجهات خرائط", "مهندسة دعم"],
    org: "أطلس لومن",
    title: "مهندسة واجهات",
    lines: [
      "بنيت محرك الخرائط الذي يستخدمه السعاة في 12 مدينة.",
      "أجبت عن أسئلة الإعداد من الحدائق التي تستخدم الخرائط.",
      "كتبت ملاحظات الإصدار لكل نسخة من الخرائط.",
    ],
    summary: "مهندسة دعم تحوّل خرائط الحدائق إلى إجابات واضحة.",
    rewritten: "بنيت محرك الخرائط الذي يستخدمه السعاة والبستانيون في 12 مدينة.",
    otherSummary: "مهندسة خرائط تكتب الأدلة التي يحتفظ بها البستانيون.",
    added: "حدّثت أدلة الإعداد مع كل نسخة من الخرائط.",
    revised: "مهندسة خرائط تكتب أدلة قصيرة للبستانيين.",
    comment: "أقصر من فضلك.",
    more: "أصلحت عيبًا في رسم الحديقة في الإصدار",
  },
} as const;

/** The name the copy of the test's job gets. */
export const copyOf = (language: Language) => `${WORDS[language].role} (2)`;

const FILES = ["maps.pdf", "support.pdf"];
const CV_PDF = [
  ...readFileSync(
    new URL("../../../../packages/resume-engine/tests/fixtures/cv.pdf", import.meta.url),
  ),
];

/** The import's turn: two CVs in `language` that show one job, with `more` lines after its three. */
function importTurn(language: Language, more: number) {
  const words = WORDS[language];
  const contact = {
    fullName: words.person,
    email: "rana@example.com",
    phone: null,
    location: null,
  };
  const cvs = FILES.map((file, index) => ({
    file,
    language,
    name: words.cvs[index],
    title: words.titles[index],
    summary: "",
    contact: { ...contact, links: [] },
    entryIds: ["lumen"],
  }));
  const lumen = {
    id: "lumen",
    type: "role",
    org: words.org,
    title: words.title,
    startDate: "2021-03",
    endDate: null,
    bullets: [
      ...words.lines,
      ...Array.from({ length: more }, (_, index) => `${words.more} ${String(index + 2)}.`),
    ],
    skills: ["TypeScript", "WebGL"],
    files: FILES,
  };
  return {
    calls: [{ name: "ac_profile_import_propose", arguments: { cvs, entries: [lumen] } }],
  };
}

/** The turn that reads the job and asks about its form, or about the form of the board it is on. */
function readTurn(language: Language, form: string, board: boolean) {
  const { company, role, description, evidence } = WORDS[language];
  return {
    calls: firstTurnCalls(form).map((call) =>
      call.name === "ac_job_record"
        ? { ...call, arguments: { company, role, description, language } }
        : call.name === "ac_route_propose"
          ? {
              ...call,
              arguments: { kind: board ? "board_form" : "employer_site", url: form, evidence },
            }
          : call,
    ),
  };
}

const fitTurn = (language: Language) => ({
  calls: [
    { name: "ac_resume_list", arguments: {} },
    {
      name: "ac_resume_propose",
      arguments: {
        cv: 2,
        reasons: [WORDS[language].reason],
        fit: { strengths: [WORDS[language].strength], gaps: [] },
      },
    },
  ],
});

const proposing = (...patches: readonly object[]) => ({
  calls: [{ name: "ac_resume_propose_diff", arguments: { patches } }],
});
const summary = (text: string) => ({ kind: "replace_summary", text, cites: [1] });

/** The first model's version, with two changes. */
export const firstVersion = (language: Language) => {
  const { summary: text, rewritten } = WORDS[language];
  const line = { kind: "rewrite_bullet", entry: 1, bullet: 0, text: rewritten, cites: [1] };
  return proposing(summary(text), line);
};
/** The second model's version, with three changes. */
export const secondVersion = (language: Language) => {
  const { otherSummary, added } = WORDS[language];
  return proposing(
    summary(otherSummary),
    { kind: "add_bullet", entry: 1, before: 3, text: added, cites: [1] },
    { kind: "reorder_skills", skills: ["WebGL", "TypeScript"], cites: [1] },
  );
};
export const revisedVersion = (language: Language) => proposing(summary(WORDS[language].revised));

interface Turns {
  readonly form: string;
  readonly board?: boolean;
  /** How many more lines the CV has, for one that runs past the window. */
  readonly more?: number;
  readonly after?: readonly object[];
}

/** The turns up to the fit card, and those that come after it. */
export const turnsOf = (
  language: Language,
  { form, board = false, more = 0, after = [] }: Turns,
) => [
  importTurn(language, more),
  { calls: readTurn(language, form, board).calls },
  fitTurn(language),
  ...after,
];

const CODEX = fileURLToPath(new URL("../key-codex.ts", import.meta.url));
export const SOL = { model: "gpt-6.2-sol", displayName: "GPT-6.2-Sol", isDefault: true };
export const LUNA = { model: "gpt-6.2-luna", displayName: "GPT-6.2-Luna", isDefault: false };

/** Makes `home` one of a Codex that is signed in and lists two made-up models. */
function plantHome(home: string): void {
  mkdirSync(home, { recursive: true, mode: 0o700 });
  writeFileSync(join(home, "test-login"), "chatgpt");
  writeFileSync(join(home, "test-models"), JSON.stringify([SOL, LUNA]));
}

/** The app with two Codex accounts and Claude, on stand-ins that call no AI. */
export async function twoAgents(
  name: string,
  language: Language,
  turns: readonly object[],
  siteHere?: StartOptions["siteHere"],
) {
  const own = realpathSync(freshFolder(`${name}-codex`));
  plantHome(own);
  const codexAccounts = [{ id: WORK.id, name: WORK.name }];
  const settings = { language, appearance: "light", codexPath: CODEX, codexAccounts } as const;
  const seed = (userData: string) => {
    plantHome(join(userData, "codex-accounts", WORK.id, "home"));
    return Promise.resolve();
  };
  const cues = { CODEX_HOME: own, ...(siteHere === undefined ? {} : { siteHere }) };
  return connected(name, settings, turns, { seed, cues });
}

/** Imports the two CVs through the page's own bridge, as CV import's Save keeps them. */
async function imports(page: Page, language: Language): Promise<void> {
  const { cvs, titles } = WORDS[language];
  const saved = await page.evaluate(
    async ({ files, bytes, to }) => {
      await window.applycalm.startCvImport("files");
      const { id } = await window.applycalm.openCvImport(null);
      await window.applycalm.addCvFiles(
        id,
        files.map(({ file }) => ({ name: file, bytes: new Uint8Array(bytes) })),
      );
      await window.applycalm.findCvEntries(to);
      return window.applycalm.saveCvImport({ cvs: files, contact: {}, keep: ["lumen"] });
    },
    {
      bytes: CV_PDF,
      to: await usualAgent(page),
      files: FILES.map((file, index) => ({
        file,
        name: cvs[index] ?? "",
        title: titles[index] ?? "",
      })),
    },
  );
  assert.deepEqual(saved, { kind: "saved", cvs: FILES.map((_, index) => index + 1), leftOut: [] });
}

/** From a new application to its fit card, with the person's yes to the form or the job board. */
export async function toFit(
  page: Page,
  say: Say,
  language: Language,
  { link, form = link, board = false }: { link: string; form?: string; board?: boolean },
) {
  await imports(page, language);
  await send(page, say, link);
  const card = board
    ? page.locator("article").filter({ hasText: say("site.boardQuestion") })
    : await siteCard(page, say, form);
  const yes = board ? say("site.boardConfirm") : say("site.confirm");
  await card.getByRole("button", { name: yes, exact: true }).click({ timeout: STEP_MS });
  const fit = page.locator("article").filter({ hasText: say("fit.title") });
  await shown(fit.getByText(WORDS[language].reason), { timeout: STEP_MS });
  return fit;
}

/** The page of the job at `link` and its tab name the job as the rest of the test does. */
export const namesPage = (app: RunningApp, link: string, role: string) =>
  tabPage(app, link).evaluate((name) => {
    const title = document.querySelector("h1");
    if (title !== null) title.textContent = name;
    document.title = name;
  }, role);

export const startDialog = (page: Page, say: Say) =>
  page.getByRole("dialog", { name: say("twoModels.title"), exact: true });
export const compareDialog = (page: Page, say: Say) =>
  page.getByRole("dialog", { name: say("twoModels.compareTitle"), exact: true });
export const keptDialog = (page: Page, say: Say) =>
  page.getByRole("dialog", { name: say("twoModels.keptTitle"), exact: true });

/** The picker of the first or the second model. */
export const pickerOf = (page: Page, say: Say, which: "first" | "second") =>
  startDialog(page, say)
    .getByRole("group", { name: say(`twoModels.${which}`), exact: true })
    .locator("[data-part=agent-picker]");

/** Picks `model` of `provider` for the second application, or that Codex account with its own model. */
export async function picksSecond(page: Page, say: Say, provider: string, model?: string) {
  await pickerOf(page, say, "second").click();
  const menu = page.locator("[data-part=agent-popup]");
  if (model !== undefined)
    await menu.getByRole("button", { name: provider, exact: true }).click({ timeout: STEP_MS });
  await menu
    .getByRole("option")
    .filter({ hasText: model ?? provider })
    .first()
    .click({ timeout: STEP_MS });
  await page.keyboard.press("Escape");
  await shown(menu, { state: "detached" });
}

const WIDE = { width: 1280, height: 768 };
const SMALL = { width: 960, height: 640 };

/** The window the tests press in. */
export const usualSize = (page: Page) => setPageSize(page, WIDE);

/** Takes the page as it stands in one look, in the usual or the smallest window. */
export async function picture(
  page: Page,
  path: string,
  { look = "light", small = false }: { look?: "light" | "dark"; small?: boolean } = {},
): Promise<void> {
  await appearIn(page, look);
  const size = small ? SMALL : WIDE;
  // One session sets the size and takes the picture, as another would draw the window's own size.
  const session = await page.context().newCDPSession(page);
  const as = { ...size, deviceScaleFactor: 0, mobile: false };
  await session.send("Emulation.setDeviceMetricsOverride", as);
  // The page takes its new width a moment later.
  await shownWhen(page, ({ width }) => innerWidth === width, size, { timeout: STEP_MS });
  await shown(page.locator("[data-screen]"));
  const { data } = await session.send("Page.captureScreenshot", { format: "png" });
  await session.detach();
  const png = Buffer.from(data, "base64");
  // The width and the height stand at byte 16 of a PNG.
  const [width, height] = [png.readUInt32BE(16), png.readUInt32BE(20)];
  assert.equal(width * size.height, height * size.width, "the picture has the window's shape");
  writeFileSync(`${path}-${look}${small ? "-960" : ""}.png`, png);
  await usualSize(page);
}

/** Takes the page as it stands in both looks and both windows. */
export async function pictures(page: Page, path: string): Promise<void> {
  for (const look of ["dark", "light"] as const) {
    await picture(page, path, { look, small: true });
    await picture(page, path, { look });
  }
}
