// What the two end-to-end files of the web search for pages share: the made-up pages it lists and
// the turn that names them (AGENTS.md, rule 8).
import type { Page } from "playwright-core";
import { startedSites, startFormServer } from "../forms/server.ts";
import { type Language, SITE } from "./find-jobs-steps.ts";

export const forms = await startFormServer();
export const at = (page: Parameters<typeof forms.pageUrl>[0]) =>
  forms.pageUrl(page).replace("127.0.0.1", SITE);
startedSites.push(new URL(at("jobs-en")).origin);
export const main = (page: Page) => page.locator("main");
export const button = (page: Page, name: string) =>
  main(page).getByRole("button", { name, exact: true });
export const pageRow = (page: Page, title: string) =>
  main(page).locator("[data-part=found-page]").filter({ hasText: title });

export const WORDS = {
  en: {
    typed: ["Frontend jobs in Berlin", "no agencies"],
    board: "Berlin job list",
    why: "Lists 310 frontend jobs",
  },
  ar: {
    typed: ["وظائف واجهات في القاهرة", "دون شركات توظيف"],
    board: "قائمة وظائف القاهرة",
    why: "تعرض ١٢٠ وظيفة واجهات",
  },
};
export const OPENINGS = "Openings at Kestrel Maps";
export const SIGN_IN = "Members' job board";

/** The one page a second search finds beside those of the first. */
export const MORE = "Saffron Studio vacancies";

/** The same search once more, which gives the first list again and one page that is new. */
export const moreTurn = (language: Language) => {
  const list = at(language === "en" ? "jobs-en" : "jobs-ar");
  const more = { address: at("slow"), title: MORE, why: "" };
  const pages = [{ address: list, title: WORDS[language].board, why: "" }, more];
  return { calls: [], finds: [[list, more.address]], says: JSON.stringify(pages) };
};

/** The turn that searches the web and names three of the pages its search listed. */
export const searchTurn = (language: Language, given: object = {}) => {
  const { board, why } = WORDS[language];
  const list = at(language === "en" ? "jobs-en" : "jobs-ar");
  const pages = [
    { address: list, title: board, why },
    { address: at("jobs-drawn"), title: OPENINGS, why: "" },
    { address: at("board-posting"), title: SIGN_IN, why: "" },
    // No search listed this one, so the person never sees it.
    { address: `https://made-up.example/jobs`, title: "Made up", why: "" },
  ];
  const finds = [[list, at("jobs-drawn")], [at("board-posting")]];
  return { calls: [], finds, says: JSON.stringify(pages), ...given };
};
