// What the two end-to-end files of the look again share: two made-up lists that have new jobs on their
// second day, and the scripted stand-in's turns for them (AGENTS.md, rule 8).
import { existsSync } from "node:fs";
import type { Page } from "playwright-core";
import { startedSites, startFormServer } from "../forms/server.ts";
import { fakeTasksFile, type RunningApp, shown, STEP_MS } from "./app.ts";
import { judgedTurn, type Language, listedTurn, SITE } from "./find-jobs-steps.ts";
import { toldTasks } from "./job-steps.ts";
import type { Say } from "./messages.ts";
import { until } from "./until.ts";

export const EXACT = { exact: true } as const;
export const forms = await startFormServer();
/** A page of the made-up board. The app finds two sites here, the other one by its number. */
export const onBoard = (page: Parameters<typeof forms.pageUrl>[0]) =>
  forms.pageUrl(page).replace("127.0.0.1", SITE);
export const BOARD = onBoard("jobs-daily");
export const CAREERS = forms.pageUrl("jobs-daily");
startedSites.push(new URL(BOARD).origin);

export const WORDS = {
  en: {
    editor: ["Map Editor", "Kestrel Maps", "Berlin"],
    office: ["Office Manager", "Kestrel Maps", "Vienna"],
    tiles: ["Tile Engineer", "Orchard Lane", "Leeds"],
    ui: ["UI Engineer", "Tallbird Health", "Remote"],
    again: ["Map Editor (m/w/d)", "Kestrel Maps GmbH", "Berlin, Germany"],
    data: ["Data Editor", "Orchard Lane", "Leeds"],
  },
  ar: {
    editor: ["محرّرة خرائط", "خرائط العاصفة", "القاهرة"],
    office: ["مديرة مكتب", "خرائط العاصفة", "الجيزة"],
    tiles: ["مهندسة خرائط", "بستان الحي", "طنطا"],
    ui: ["مهندسة واجهات", "عيادات النخيل", "عن بُعد"],
    again: ["محررة خرائط", "خرائط العاصفة", "القاهرة، مصر"],
    data: ["محرّرة بيانات", "بستان الحي", "طنطا"],
  },
} as const;
export type Name = keyof (typeof WORDS)["en"];

export const jobsOf = (language: Language, names: readonly Name[]) =>
  names.map((name) => {
    const [title, company, place] = WORDS[language][name];
    const fits = { text: title, quote: title };
    return { title, company, place, verdict: "good" as const, fits, gap: null };
  });
/** The turn that reads those jobs, for a search that names no wish. */
export const reads = (language: Language, names: readonly Name[], given: object = {}) => ({
  ...listedTurn(jobsOf(language, names), []),
  ...given,
});
export const judges = (language: Language, names: readonly Name[]) =>
  judgedTurn(jobsOf(language, names));

export interface Way {
  readonly userData: string;
  readonly app: RunningApp;
  readonly page: Page;
  readonly say: Say;
  readonly language: Language;
  readonly picture: (name: string) => Promise<unknown>;
}

export const main = (page: Page) => page.locator("main");
export const button = (page: Page, name: string) =>
  main(page).getByRole("button", { name, ...EXACT });
export const titleOf = ({ language }: Way, name: Name) => WORDS[language][name][0];
export const isolated = (text: string) => `\u2068${text}\u2069`;
export const numbered = ({ say, language }: Way, key: string, many: number) =>
  say(`${key}_${new Intl.PluralRules(language).select(many)}`, { n: String(many) });

export const ended = ({ page, say }: Way) =>
  // The card of a reading the person ended has one more.
  shown(button(page, say("findAgain.press")).first(), { timeout: STEP_MS });
export const listTabs = (app: RunningApp): readonly Page[] =>
  (app.page.context().browser()?.contexts() ?? [])
    .flatMap((each) => each.pages())
    .filter((each) => each.url().includes("/jobs-daily"));
export const turnsBegun = ({ userData }: Way, count: number) =>
  until(`turn ${String(count)}`, () => {
    const begun = existsSync(fakeTasksFile(userData)) ? toldTasks(userData).length : 0;
    return begun >= count ? true : undefined;
  });

/** Has the list on show have its new jobs from its next load on, as on the next day. */
export async function tomorrow({ app }: Way): Promise<void> {
  for (const tab of listTabs(app)) await tab.evaluate(() => localStorage.setItem("today", "yes"));
}
