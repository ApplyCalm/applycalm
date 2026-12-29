// A fill turn's moves keep to the form it started on (ARCHITECTURE §4.4): once the person takes
// that form's host back during the turn, its moves are refused as taken back, even while a host
// they confirmed before is still held (council of fill-goes-on).
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { decideNavigate } from "@applycalm/browser-engine/guard/navigate";
import { askSiteSeen, handOffPortal } from "@applycalm/core/portal";
import {
  append,
  endRun,
  listConfirmedSites,
  proposeRoute,
  revokeConfirmedSite,
  runsOf,
  startRun,
} from "@applycalm/core/runs";
import { cvDocx } from "@applycalm/resume-engine/docx";
import { parsePrintableCv } from "../../src/shared/cv-sheet.ts";
import { fillingTurn } from "../../src/main/job-fill.ts";
import { goOn, type NextTurns } from "../../src/main/job-next.ts";
import { openWorkspace } from "../../src/main/workspace.ts";
import { answerCard } from "../../../../packages/core/tests/site-card.ts";
import { approvedFill, LINK, ORCHARD } from "./approved-fill.ts";

// Made-up data only (AGENTS.md, rule 8).
const PRINTED = {
  language: "ar",
  direction: "rtl",
  name: "رنا صالح",
  title: "مهندسة دعم",
  contact: ["rana@example.com"],
  summary: "",
  skillsHeading: "المهارات",
  skills: ["SQL"],
  sections: [],
};
const CARD = { language: "ar", name: "رنا صالح", headline: "", sections: [] };

/** What the turns of an application read, with no turn at work. */
const nextOf = (folder: string, workspace: NextTurns["workspace"]): NextTurns => ({
  workspace,
  folder,
  changed: () => undefined,
  playbooks: [],
  appLanguage: () => "en",
  runTurn: () => Promise.resolve(false),
  runIfIdle: () => Promise.resolve(false),
});

const BIRCH = "https://careers.birch-mill.example/apply/7";

void test("a fill turn whose form's host the person took back refuses its moves as taken back, with an older host held", async () => {
  const folder = mkdtempSync(join(tmpdir(), "applycalm-job-fill-"));
  try {
    const workspace = openWorkspace(folder);
    const application = await approvedFill(workspace, folder, [ORCHARD, BIRCH]);
    const { fillSite } = await fillingTurn(nextOf(folder, workspace), application, LINK);
    assert.equal((await fillSite?.())?.form, BIRCH);
    // The person takes Birch's host back in Settings while the agent fills its form.
    const rows = await workspace(listConfirmedSites);
    const birch = rows.find((row) => row.domain === "careers.birch-mill.example");
    assert.ok(birch);
    await workspace(revokeConfirmedSite(birch.id));
    const filling = await fillSite?.();
    assert.ok(filling);
    assert.deepEqual(filling, { sites: [ORCHARD], form: BIRCH });
    const page = { jobLink: LINK, links: new Map<string, string>(), namedHosts: [], filling };
    assert.deepEqual(decideNavigate({ kind: "confirmed-form" }, page), {
      verdict: "refuse",
      reason: "form_taken_back",
    });
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

void test("a fill turn is told of ApplyCalm's own files beside the person's CV, and beside its PDF only of the Word copy an approval made", async () => {
  const folder = mkdtempSync(join(tmpdir(), "applycalm-job-fill-"));
  try {
    const workspace = openWorkspace(folder);
    const application = await approvedFill(workspace, folder, [ORCHARD]);
    const task = async () => {
      const { turn } = await fillingTurn(nextOf(folder, workspace), application, LINK);
      return (typeof turn === "function" ? await turn(new AbortController().signal) : turn).task;
    };
    const first = await task();
    assert.ok(first.includes('"cv":"resume.pdf"'));
    assert.ok(!first.includes("otherCvs"));
    const [dir = ""] = readdirSync(join(folder, "applications"));
    const at = join(folder, "applications", dir);
    const printed = parsePrintableCv(PRINTED);
    writeFileSync(join(at, "resume.json"), JSON.stringify({ printed, card: CARD }));
    writeFileSync(join(at, "resume.docx"), "Word");
    assert.ok((await task()).includes('"cv":"resume.pdf"'), "no copy of the approved CV");
    writeFileSync(join(at, "resume.docx"), cvDocx(printed));
    assert.ok((await task()).includes('"cv":"resume.docx","otherCvs":["resume.pdf"]'));
    const run = await workspace(startRun(application, "codex"));
    const file = "original/Rana Example CV.docx";
    const on = "2026-12-23T09:00:00.000Z";
    await workspace(append(run, [{ kind: "tailorApproved", kept: [], file, at: on }]));
    const own = `"cv":"${file}","otherCvs":`;
    assert.ok((await task()).includes(`${own}["resume.docx","resume.pdf"]`));
    writeFileSync(join(at, "resume.docx"), "Word");
    assert.ok((await task()).includes(`${own}["resume.pdf","resume.docx"]`));
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

/** The tasks of the turns that run once the agent met a portal's sign-in and the person answered. */
async function afterPortal(confirmed: boolean, endedWell = true) {
  const folder = mkdtempSync(join(tmpdir(), "applycalm-job-fill-"));
  try {
    const workspace = openWorkspace(folder);
    const application = await approvedFill(workspace, folder, [ORCHARD]);
    const ran: string[] = [];
    const next: NextTurns = {
      ...nextOf(folder, workspace),
      // The fill meets the sign-in, and the person answers its card before the turn is over.
      runTurn: async () => {
        ran.push("fill");
        const run = await workspace(startRun(application, "codex"));
        await workspace(handOffPortal(run, "This portal wants a national sign-in."));
        const domain = new URL(ORCHARD).hostname;
        await workspace(answerCard(application, { domain, confirmed }));
        await workspace(endRun(run, "ended"));
        return endedWell;
      },
      runIfIdle: async (scope) => {
        const turn = "turn" in scope ? scope.turn : undefined;
        assert.ok(turn);
        const made = typeof turn === "function" ? await turn(new AbortController().signal) : turn;
        ran.push(made.task.includes("application pack") ? "pack" : "another");
        const run = await workspace(startRun(application, "codex"));
        const at = "2026-12-25T09:00:00.000Z";
        const pack = {
          kind: "pack",
          file: "resume.pdf",
          answers: [],
          note: "Attach it.",
          at,
        } as const;
        await workspace(append(run, [pack]));
        await workspace(endRun(run, "ended"));
        return true;
      },
    };
    await goOn(next, application, LINK);
    const events = (await workspace(runsOf(application))).flatMap(({ events: of }) => of);
    return { ran, last: events.at(-1)?.kind };
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

void test("a portal the person takes by hand while the fill still ends goes on to the pack", async () => {
  assert.deepEqual(await afterPortal(false), { ran: ["fill", "pack"], last: "pack" });
});

void test("a fill the person stopped goes on to no pack, though they took the portal by hand", async () => {
  assert.deepEqual(await afterPortal(false, false), { ran: ["fill"], last: "siteAnswer" });
});

void test("a site the person says is no portal waits for their Hand back after its sign-in", async () => {
  assert.deepEqual(await afterPortal(true), { ran: ["fill"], last: "siteAnswer" });
});

/** What the fill reads once the person said that the form is on no portal, and on a board or not. */
async function toldAfterNone(board: boolean) {
  const folder = mkdtempSync(join(tmpdir(), "applycalm-job-fill-"));
  try {
    const workspace = openWorkspace(folder);
    const application = await approvedFill(workspace, folder, [ORCHARD]);
    const run = await workspace(startRun(application, "codex"));
    const domain = new URL(ORCHARD).hostname;
    const allow = () => workspace(answerCard(application, { domain, confirmed: true }));
    if (board) {
      const evidence = "The board takes it.";
      await workspace(proposeRoute(run, { kind: "board_form", url: ORCHARD, evidence }));
      await workspace(askSiteSeen(run, domain, []));
      await allow();
    }
    await workspace(handOffPortal(run, "This portal wants a national sign-in."));
    await workspace(endRun(run, "ended"));
    await allow();
    const { turn } = await fillingTurn(nextOf(folder, workspace), application, LINK);
    const { task } = typeof turn === "function" ? await turn(new AbortController().signal) : turn;
    const data = JSON.parse(task.slice(task.lastIndexOf("\n") + 1));
    return [data.form, data.board, data.notPortal];
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

void test("the fill of a site the person says is no portal hears so, and of a job board where it is one", async () => {
  assert.deepEqual(await toldAfterNone(false), [ORCHARD, undefined, true]);
  assert.deepEqual(await toldAfterNone(true), [ORCHARD, true, true]);
});
