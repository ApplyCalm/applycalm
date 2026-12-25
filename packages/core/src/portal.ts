// A government job portal, where many countries ask for a national sign-in or number, so the person
// fills it by hand (owner, 2026-12-25; PRD, Journey C1). The agent names the signs it saw there, a
// rule here weighs them, and the person decides on the site card, as they can on any later day.
import { Clock, Effect, Schema } from "effect";
import { SqlClient } from "effect/sql";
import { AT_WORK, routeColumns, statusOf } from "./applications.ts";
import { handOff } from "./fill.ts";
import { dueByAnswers } from "./fit.ts";
import { questionWaits, readyStands } from "./page-waits.ts";
import { closedBeforeApplying } from "./postings.ts";
import type { RunEvent } from "./run-events.ts";
import {
  answerSite,
  append,
  AskChanged,
  askSite,
  changeApplication,
  changeStatus,
  routeOf,
  runsOf,
  type StoredRun,
  waitingAsk,
} from "./runs.ts";

/** What the agent can see of a government job portal, in a site's own language. */
export const PortalSign = Schema.Literals(["national_sign_in", "national_number", "state_portal"]);
export type PortalSign = typeof PortalSign.Type;

// The part of a domain a government keeps for itself, before its country's code or alone.
const GOVERNMENT = /(?:^|\.)(?:(?:gov|govt|gob|gub|gouv|go|gv)\.(?:[a-z]{2}|xn--[a-z0-9-]+)|gov)$/;

/**
 * Whether `signs` on `host` make a portal. A way in that only a country's own people have is enough
 * alone. A site's word that it is the state's counts only on a government's host, and that host
 * alone says nothing, since a public hospital's or a city's own form stands there too.
 */
export const isPortal = (signs: readonly PortalSign[], host: string): boolean =>
  signs.includes("national_sign_in") ||
  signs.includes("national_number") ||
  (signs.includes("state_portal") && host.includes(".") && GOVERNMENT.test(host.toLowerCase()));

/** Asks the person about `domain` as `askSite` does, on a portal's card when `signs` make it one. */
export const askSiteSeen = (id: number, domain: string, signs: readonly PortalSign[]) =>
  askSite(id, domain, isPortal(signs, domain));

type SiteCard = Extract<RunEvent, { kind: "site" }>;

/** The last site card of `runs` but a frame's, and the person's answer to it, once given. */
function lastCard(runs: readonly StoredRun[]) {
  const events = runs.flatMap((run) => run.events);
  const at = events.findLastIndex((event) => event.kind === "site" && !event.framed);
  const card = events[at];
  if (card?.kind !== "site") return undefined;
  const answer = events.slice(at).find((event) => event.kind === "siteAnswer");
  return { card, answer: answer?.kind === "siteAnswer" ? answer.confirmed : undefined };
}

const isPortals = (event: RunEvent): event is SiteCard => event.kind === "site" && !!event.portal;

/**
 * Keeps that run `id`'s agent, filling, met a portal's sign-in and gave the person the tab, and asks
 * them once whether to go on by hand. Only the stored route names the site, as the page of the
 * sign-in may be on any host.
 */
export const handOffPortal = (id: number, message: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const handing = Effect.gen(function* () {
      yield* handOff(id, { reason: "login_required", message });
      const { application, address } = yield* routeOf(id);
      const events = (yield* runsOf(application)).flatMap((run) => run.events);
      if (address === null || events.some(isPortals)) return;
      if ((yield* waitingAsk(application)) !== undefined) return;
      yield* askSite(id, new URL(address).hostname, true);
    });
    yield* sql.withTransaction(handing);
  });

/** Whether what the person sends is there: the form as handed over, or by hand the kept pack. */
const isReady = (runs: readonly StoredRun[], filled: boolean): boolean =>
  filled
    ? readyStands(runs) && !questionWaits(runs)
    : runs.some((run) => run.events.some((event) => event.kind === "pack"));

/** Whether the person may change their answer on `application`'s last card, with `runs`. */
const canChange = (application: number, runs: readonly StoredRun[]) =>
  Effect.gen(function* () {
    if (!AT_WORK.includes(yield* statusOf(application))) return false;
    if (yield* closedBeforeApplying(application)) return false;
    return runs.at(-1)?.state !== "working";
  });

/**
 * Keeps that the person changed how they apply on the portal whose answered card showed `domain`,
 * asked at `asked`: by hand, or filled by the agent. The feed gets the card and the new answer
 * again, so whatever reads the last card reads this one. No turn may be at work.
 */
export const changePortalAnswer = (
  application: number,
  given: { readonly domain: string; readonly asked: string; readonly confirmed: boolean },
) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const at = new Date(yield* Clock.currentTimeMillis).toISOString();
    const { domain, asked, confirmed } = given;
    const changing = Effect.gen(function* () {
      const runs = yield* runsOf(application);
      const last = lastCard(runs);
      const shown = last?.card.domain === domain && last.card.at === asked;
      const run = runs.at(-1);
      if (run === undefined || !last?.card.portal || !shown || last.answer !== !confirmed)
        return yield* new AskChanged({ domain });
      if (!(yield* canChange(application, runs)) || (yield* waitingAsk(application)))
        return yield* new AskChanged({ domain });
      const { address } = last.card;
      yield* append(run.id, [{ ...last.card, at }]);
      if (confirmed) yield* changeApplication(application, routeColumns("board_form", address));
      yield* answerSite(application, { domain, asked: at, confirmed });
      const due = yield* dueByAnswers(application);
      const waiting = isReady(runs, confirmed) ? "ready" : "needs_you";
      return yield* changeStatus(application, due === "none" ? waiting : "in_progress");
    });
    yield* sql.withTransaction(changing);
  });

/** Keeps the person's answer on a site card, or the `change` of one they gave about a portal. */
export const keepSiteAnswer = (
  application: number,
  { change, ...given }: Parameters<typeof changePortalAnswer>[1] & { readonly change?: true },
) => (change ? changePortalAnswer(application, given) : answerSite(application, given));
