// Which PDF a phone sees the pages of, and when it sees none (ARCHITECTURE §8). The print and the
// drawing need windows, so here they answer with what they were given, and cv-pages.e2e.ts runs
// them. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { CV_PAGES_MAX } from "@applycalm/core/phone-link/job";
import { keepOriginal, withOriginals } from "@applycalm/core/cv-originals";
import { endRun, runsOf, startRun } from "@applycalm/core/runs";
import { approveTailoring, keepTailoring } from "@applycalm/core/tailor";
import { askForChanges } from "@applycalm/core/tailor-ask";
import { moveApplication } from "@applycalm/core/tracking";
import type { PrintableCv } from "@applycalm/resume-engine/print";
import { Schema } from "effect";
import { type Asker, Refused, THE_PAGE } from "../../src/main/asker.ts";
import { tailoredView } from "../../src/main/cv-approve.ts";
import { cvPage, wordsOn } from "../../src/main/cv-page.ts";
import type { PageAsked } from "../../src/main/pdf-page.ts";
import { CvPageSchema } from "../../src/shared/cv-page.ts";
import type { DrawnPage } from "../../src/shared/pdf-page.ts";
import { before, shared, waiting } from "./approval-setup.ts";

const OWN = new TextEncoder().encode("%PDF-1.7 a made-up CV");
const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes);
const DRAWN = { pages: 1, width: 2, height: 3, jpeg: "/9j/", text: "As drawn" };

/** What becomes of a PDF that PDF.js cannot open. */
const broken = () => Promise.resolve("unreadable" as const);

type Draws = (asked: PageAsked) => Promise<DrawnPage | "noPage" | "unreadable">;

/** A CV whose changes wait on the person, with what draws the pages of its PDF. */
async function card(language = "en") {
  const made = await waiting(language);
  const { workspace, folder, messages, application, cv, role } = made;
  // The changes waiting now are none, so the person asks for some.
  await workspace(askForChanges(application, { comments: [], dropped: [] }));
  const run = await workspace(startRun(application, "codex"));
  const patch = {
    kind: "rewrite_bullet",
    entry: role,
    bullet: 0,
    text: "Measured distances across 12 cities",
    cites: [role],
  } as const;
  await workspace(keepTailoring(run, [patch]));
  await workspace(endRun(run, "ended"));
  const files = {
    workspace,
    folder,
    messages,
    faces: () => Promise.resolve([]),
    drawing: "/drawing",
  };
  const gives = (bytes: Uint8Array, kind: "pdf" | "docx" = "pdf") => {
    const given = { name: `Rana Example.${kind}`, kind, bytes, hasText: true } as const;
    return workspace(withOriginals(folder, keepOriginal(folder, cv, given)));
  };
  const revision = async () => {
    const events = (await workspace(runsOf(application))).flatMap((one) => one.events);
    return (await tailoredView(files, application, events))?.revision ?? "";
  };
  const printed: PrintableCv[] = [];
  const drawn: PageAsked[] = [];
  const sees = (
    asked: { revision: string; kept?: readonly number[]; own?: boolean; page?: number },
    draws: Draws = () => Promise.resolve(DRAWN),
    asker: Asker = THE_PAGE,
  ) =>
    cvPage(
      files,
      { application: String(application), kept: [], own: false, page: 1, ...asked },
      {
        print: (one) => {
          printed.push(one);
          return Promise.resolve(new TextEncoder().encode(JSON.stringify(one)));
        },
        draw: (one) => {
          drawn.push(one);
          return draws(one);
        },
      },
      asker,
    );
  return { ...made, gives, revision, printed, drawn, sees };
}

void test("a phone sees the page it asks for of the PDF with the changes kept, and of no other", async () => {
  const { revision, printed, drawn, sees } = await card();
  const read = await revision();
  assert.deepEqual(await sees({ revision: read, kept: [0], page: 2 }), DRAWN);
  await sees({ revision: read });
  const bullets = printed.map(({ sections }) => sections[0]?.entries[0]?.bullets);
  const kept = "Measured distances across 12 cities";
  assert.deepEqual(bullets, [
    [kept, before],
    [shared, before],
  ]);
  // What is drawn is what was printed.
  assert.deepEqual(
    drawn.map(({ files, pdf, page }) => [files, text(pdf), page]),
    [
      ["/drawing", JSON.stringify(printed[0]), 2],
      ["/drawing", JSON.stringify(printed[1]), 1],
    ],
  );
});

void test("a phone sees the pages of the person's own file as they gave it", async () => {
  const { gives, revision, printed, drawn, sees } = await card();
  await gives(OWN);
  assert.deepEqual(await sees({ revision: await revision(), own: true }), DRAWN);
  assert.deepEqual([printed.length, drawn.map(({ pdf }) => text(pdf))], [0, [text(OWN)]]);
});

void test("a file that is no PDF, or one that does not open, has no picture", async () => {
  const { gives, revision, drawn, sees } = await card();
  await gives(OWN);
  assert.equal(await sees({ revision: await revision(), own: true }, broken), "noPicture");
  await gives(OWN, "docx");
  assert.equal(await sees({ revision: await revision(), own: true }), "noPicture");
  assert.equal(drawn.length, 1);
});

void test("a phone sees no page of a CV or a file that changed since it read the card", async () => {
  const { gives, revision, exclude, workspace, printed, drawn, sees } = await card();
  await gives(OWN);
  const read = await revision();
  await gives(new TextEncoder().encode("%PDF-1.7 another made-up CV"));
  assert.equal(await sees({ revision: read, own: true }), "changed");
  assert.equal(await sees({ revision: read }), "changed");
  const next = await revision();
  await exclude(workspace);
  assert.equal(await sees({ revision: next }), "changed");
  assert.deepEqual([printed.length, drawn.length], [0, 0]);
});

void test("a phone sees no page once nothing waits for its approval", async () => {
  const archived = await card();
  const read = await archived.revision();
  await archived.workspace(moveApplication(archived.application, "archived"));
  assert.equal(await archived.sees({ revision: read }), "notWaiting");
  const approved = await card();
  const last = await approved.revision();
  await approved.workspace(approveTailoring(approved.application, [], "resume.pdf"));
  assert.equal(await approved.sees({ revision: last }), "notWaiting");
  assert.deepEqual([archived.drawn.length, approved.drawn.length], [0, 0]);
});

void test("a phone sees the pages while the agent works on the person's comments", async () => {
  const { revision, workspace, application, sees } = await card();
  const comments = [{ index: 0, line: "Measured distances across 12 cities", text: "Shorter" }];
  await workspace(askForChanges(application, { comments, dropped: [] }));
  await workspace(startRun(application, "codex"));
  assert.deepEqual(await sees({ revision: await revision() }), DRAWN);
});

void test("a phone sees no page that was drawn while the approval stopped waiting", async () => {
  const { revision, workspace, application, sees } = await card();
  const approved: Draws = async () => {
    await workspace(approveTailoring(application, [], "resume.pdf"));
    return DRAWN;
  };
  assert.equal(await sees({ revision: await revision() }, approved), "notWaiting");
});

void test("a page past the last one and a phone removed meanwhile are refused", async () => {
  const { revision, sees } = await card();
  const read = await revision();
  await assert.rejects(
    sees({ revision: read }, () => Promise.resolve("noPage")),
    Refused,
  );
  let allowed = true;
  const removed: Draws = () => {
    allowed = false;
    return Promise.resolve(DRAWN);
  };
  await assert.rejects(
    sees({ revision: read }, removed, { ...THE_PAGE, still: () => allowed }),
    Refused,
  );
});

void test("a screen reader gets an Arabic CV in its own words on the first page, and no misread ones", async () => {
  const { gives, revision, sees } = await card("ar");
  const words = async (asked: { own?: boolean; page?: number }, pages = 1) => {
    const page = await sees({ revision: await revision(), ...asked }, () =>
      Promise.resolve({ ...DRAWN, pages }),
    );
    if (typeof page === "string") return page;
    const { text: said, onFirst } = page;
    return { said, onFirst };
  };
  const lines = ["Cartographer", "الخبرة", "Cartographer", "Sample Geo", shared, before];
  const said = lines.join("\n");
  assert.deepEqual(await words({}), { said, onFirst: undefined });
  // The print does not say which line stands on which page, so the first one has them all.
  assert.deepEqual(await words({}, 3), { said, onFirst: true });
  for (const page of [2, 3])
    assert.deepEqual(await words({ page }, 3), { said: "", onFirst: true });
  await gives(OWN);
  for (const page of [1, 2])
    assert.deepEqual(await words({ own: true, page }, 2), { said: "", onFirst: undefined });
});

/** An Arabic CV that holds `summary` alone. */
const arabicCv = (summary: string): PrintableCv => ({
  template: "compact",
  language: "ar",
  direction: "rtl",
  name: "",
  title: "",
  contact: [],
  summary,
  skillsHeading: "",
  skills: [],
  sections: [],
});

/** The words of page `page` of a long print of it. */
const on = (summary: string, page: number) =>
  wordsOn({ pages: 90, text: "misread" }, arabicCv(summary), { own: false, page });

void test("an Arabic CV too long for one answer has no words, and no page that leads to them", () => {
  const long = "س".repeat(200_000);
  assert.deepEqual(on(long, 1), { text: long, onFirst: true });
  for (const page of [1, 2]) assert.deepEqual(on(`${long}س`, page), { text: "" });
});

void test("a call names one page of those a phone may see", () => {
  const read = Schema.is(CvPageSchema);
  const asked = { application: "1", revision: "a".repeat(64), kept: [0], own: false };
  for (const page of [1, CV_PAGES_MAX]) assert.equal(read({ ...asked, page }), true);
  for (const page of [0, 1.5, CV_PAGES_MAX + 1, undefined])
    assert.equal(read({ ...asked, page }), false);
});
