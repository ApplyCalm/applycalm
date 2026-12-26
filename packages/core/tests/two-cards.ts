// What the tests of "Tailor with two models" share: an application whose CV card waits, the press,
// and the turn in which a model makes its version. Made-up data only.
import { twoVersions } from "../src/compare-cvs.ts";
import { proposeCv } from "../src/fit.ts";
import { addRunEvent, askSite, endRun, proposeRoute, type RouteProposal } from "../src/runs.ts";
import { keepTailoring } from "../src/tailor.ts";
import { tailorWithTwo, type TwoModels } from "../src/two-models.ts";
import { atTime, CHANGES, HOST, inStore, MINUTE, NOW, ON_SITE, startRun } from "./family.ts";
import { FIT, REASONS, recorded } from "./fit-job.ts";
import { answerCard } from "./site-card.ts";

export const LATER = NOW + MINUTE;
export const SITE = { address: ON_SITE.url, board: false };
const CODEX = { account: null, model: "gpt-5.4", effort: "high", serviceTier: null };
const CLAUDE = { account: null, model: null, effort: null, serviceTier: null };
export const FIRST = CODEX;
export const SECOND = { ...CLAUDE, cliModel: "claude/opus" };

/**
 * An application whose CV card waits, by a form on a site its person confirmed, or with no form.
 * After that yes its agent finds the form at `moved`, when given. With `portal`, the card says that
 * the site looks like a government portal, and that is what its person answers.
 */
export async function carded(
  folder: string,
  route: RouteProposal = ON_SITE,
  { moved, portal }: { readonly moved?: RouteProposal; readonly portal?: "none" | "by hand" } = {},
) {
  const { application, runId, maps, support } = await recorded(folder, false);
  await atTime(folder, NOW, proposeRoute(runId, route));
  const { url } = route;
  if (url !== undefined && route.kind !== "board_only") {
    await atTime(folder, NOW, askSite(runId, HOST, portal !== undefined));
    const confirmed = portal !== "by hand";
    await atTime(folder, NOW, answerCard(application, { domain: HOST, confirmed }));
  }
  if (moved !== undefined) await atTime(folder, NOW, proposeRoute(runId, moved));
  await atTime(folder, NOW, proposeCv(runId, { cv: maps, reasons: REASONS, fit: FIT }));
  await atTime(folder, NOW, endRun(runId, "ended"));
  const given: TwoModels = {
    cv: support,
    language: "de",
    site: url === undefined ? null : { address: url, board: route.kind === "board_form" },
    first: FIRST,
    second: SECOND,
  };
  return { application, maps, support, given };
}

export const start = (folder: string, application: number, given: TwoModels) =>
  atTime(folder, LATER, tailorWithTwo(folder, application, given));

/** The turn of `application` in which `model` proposes `patches`. */
export async function tailors(
  folder: string,
  application: number,
  model: string,
  patches = CHANGES,
) {
  const run = await atTime(folder, LATER, startRun(application, "codex"));
  const used = { ...CODEX, accountName: null, model };
  await atTime(folder, LATER, addRunEvent(run, { kind: "agentUsed", ...used }));
  await atTime(folder, LATER, keepTailoring(run, patches));
  await atTime(folder, LATER, endRun(run, "ended"));
}

export const [ONE, TWO] = [CHANGES.slice(0, 1), CHANGES.slice(1)];

/** The two applications, with the models that made their versions, once both did. */
export async function compared(folder: string) {
  const { application, given } = await carded(folder);
  const made = await start(folder, application, given);
  await tailors(folder, application, "gpt-5.4", ONE);
  await tailors(folder, made, "opus", TWO);
  return { application, made };
}

/** What `twoVersions` gives from `id`: each side's application, its changes and its model. */
export const versions = async (folder: string, id: number) => {
  const both = await inStore(folder, twoVersions(id));
  if (both === undefined) return undefined;
  return [both.first, both.fork].map((side) =>
    side.made === "due"
      ? [side.id, "due"]
      : [side.id, side.made.cv.patches, side.made.agent?.model],
  );
};
