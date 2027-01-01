// The import as a person walks through it: its button on the CVs page, a dropped file, Read my CVs,
// and the way to another page and back. The scripted agent finds one made-up job in FILE.
import type { Page } from "playwright-core";
import { shown, STEP_MS } from "./app.ts";
import { dropFile } from "./cv-drop.ts";
import type { Say } from "./messages.ts";

// Made-up data only (AGENTS.md, rule 8).
export const FILE = "lina.pdf";

/** The call that hands back what the agent found in the dropped `file`: one job. */
export const proposes = (file: string, email: string | null) => ({
  name: "ac_profile_import_propose",
  arguments: {
    cvs: [
      {
        file,
        language: "en",
        name: "Shop",
        title: "Bookseller",
        summary: "",
        contact: {
          fullName: "Lina Example",
          email,
          phone: null,
          location: null,
          links: [],
        },
        entryIds: ["shop"],
      },
    ],
    entries: [
      {
        files: [file],
        id: "shop",
        type: "role",
        org: "Harbor Books",
        title: "Bookseller",
        startDate: "2019",
        endDate: "2021",
        bullets: ["Ran the children's corner."],
        skills: [],
      },
    ],
  },
});
export const PROPOSE = proposes(FILE, "lina@example.com");

export const status = (page: Page) => page.evaluate(() => window.applycalm.getCvImportStatus());
export const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
export const cvTitle = (page: Page, say: Say) => page.getByLabel(say("import.cvTitle")).first();

const sidebar = (page: Page, name: string) =>
  page.locator("[data-part=sidebar]").getByRole("link", { name }).click();

/** Opens an empty My profile, away from the import. */
export async function leave(page: Page, say: Say): Promise<void> {
  await sidebar(page, say("frame.profile"));
  await shown(page.locator('[data-screen="profile"]'), { timeout: STEP_MS });
}

/** Opens the import as a person does, from the CVs page. */
export async function comeBack(page: Page, say: Say): Promise<void> {
  await sidebar(page, say("frame.cv"));
  await button(page, say("cvs.add")).click();
  await shown(page.locator('[data-screen="cv/import"]'), { timeout: STEP_MS });
}

/** Drops `file` on the open import and starts Read my CVs. */
export async function read(page: Page, say: Say, file = FILE): Promise<void> {
  await dropFile(page, file);
  await shown(page.getByText(say("import.read"), { exact: true }), { timeout: STEP_MS });
  await button(page, say("import.find")).click();
}

export const found = (page: Page, say: Say) =>
  shown(page.getByText(say("import.found"), { exact: true }), { timeout: STEP_MS });
