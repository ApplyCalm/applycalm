// A government job portal, where many countries ask for a national sign-in or number, so the person
// fills it by hand (owner, 2026-12-25; PRD, Journey C1). The agent names the signs it saw there and
// a rule here weighs them. On the card the person can say that the site is no such portal.
import { Clock, Effect, Schema } from "effect";
import { SqlClient } from "effect/sql";
import { AT_WORK, routeColumns, statusOf } from "./applications.ts";
import { handOff } from "./fill.ts";
import { dueByAnswers } from "./fit.ts";
import { pageWaitsAfter, questionWaits, readyStands } from "./page-waits.ts";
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

/** Whether the person's last word on a portal's card about `host` in `events` is that it is none. */
export function saidNone(events: readonly RunEvent[], host: string): boolean {
  const at = events.findLastIndex((event) => isPortals(event) && event.domain === host);
  const answer = at === -1 ? undefined : events.slice(at).find((e) => e.kind === "siteAnswer");
  return answer?.kind === "siteAnswer" && answer.confirmed;
}

/**
 * Asks the person about `domain` as `askSite` does, on a portal's card when `signs` make it one,
 * unless they said before that it is none.
 */
export const askSiteSeen = (id: number, domain: string, signs: readonly PortalSign[]) =>
  Effect.gen(function* () {
    const { application } = yield* routeOf(id);
    const events = (yield* runsOf(application)).flatMap((run) => run.events);
    const portal = isPortal(signs, domain) && !saidNone(events, domain.toLowerCase());
    yield* askSite(id, domain, portal);
  });

/**
 * Keeps that run `id`'s agent, filling, met a portal and gave the person the tab, and asks them once
 * whether it is one, which they fill by hand. Only the stored route names the site, as the page of a
 * sign-in may be on any host. While a frame's card waits, this one comes after it (`nextCard`). The
 * reason names no sign-in, as a portal may ask for none.
 */
export const handOffPortal = (id: number, message: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const handing = Effect.gen(function* () {
      yield* handOff(id, { reason: "site_not_confirmed", message, portal: true });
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

/** Sets the status `application` has after a last word on a portal, by what is then due or ready. */
const settle = (application: number, filled: boolean) =>
  Effect.gen(function* () {
    const runs = yield* runsOf(application);
    const due = !pageWaitsAfter(runs) && (yield* dueByAnswers(application)) !== "none";
    const waiting = isReady(runs, filled) ? "ready" : "needs_you";
    yield* changeStatus(application, due ? "in_progress" : waiting);
  });

/** Whether the person said yes in `events` to a job board's own card about `host`, as their last word. */
function allowedBoard(events: readonly RunEvent[], host: string): boolean {
  const at = events.findLastIndex(
    (event) => event.kind === "site" && !!event.board && !event.portal && event.domain === host,
  );
  const answer = at === -1 ? undefined : events.slice(at).find((e) => e.kind === "siteAnswer");
  return answer?.kind === "siteAnswer" && answer.confirmed;
}

/** Puts a card about the site of the form at `address`, a job board's, on the feed of run `run`. */
const putCard = (
  { application, run }: { readonly application: number; readonly run: number },
  { address, ...marks }: Pick<SiteCard, "address" | "portal" | "onBoard">,
) =>
  Effect.gen(function* () {
    const at = new Date(yield* Clock.currentTimeMillis).toISOString();
    const domain = new URL(address).hostname;
    yield* changeApplication(application, routeColumns("board_form", address));
    yield* append(run, [{ kind: "site", address, domain, board: true, ...marks, at }]);
    yield* changeStatus(application, "needs_you");
  });

/** Gives a portal that is none back to the job board it is on, which asks for a yes of its own. */
const backToBoard = (application: number, run: number, { address, domain }: SiteCard) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const events = (yield* runsOf(application)).flatMap((one) => one.events);
    if (allowedBoard(events, domain))
      return yield* changeApplication(application, routeColumns("board_form", address));
    yield* sql`DELETE FROM confirmed_sites WHERE application_id = ${application} AND domain = ${domain}`;
    return yield* putCard({ application, run }, { address });
  });

/**
 * Goes on from the answer just kept on a card of `application`: a portal met while a frame's card
 * waited gets its own card now, a job board that is no portal gets the board's, and an answer on
 * that one leaves what is due or ready then.
 */
const nextCard = (application: number) =>
  Effect.gen(function* () {
    const runs = yield* runsOf(application);
    const run = runs.at(-1);
    const events = runs.flatMap((one) => one.events);
    const card = events.findLast((event) => event.kind === "site");
    const answer = events.findLast((event) => event.kind === "siteAnswer");
    if (run === undefined || card === undefined || answer === undefined) return;
    if (!events.some(isPortals)) {
      const { route, address } = yield* routeOf(run.id);
      const met = events.some((event) => event.kind === "handoff" && event.portal);
      if (!met || address === null) return;
      const board = route === "board_form" ? { onBoard: true as const } : {};
      yield* putCard({ application, run: run.id }, { address, portal: true, ...board });
    } else if (card.portal && card.onBoard && answer.confirmed) {
      yield* backToBoard(application, run.id, card);
    } else if (card.board && !card.portal) yield* settle(application, answer.confirmed);
  });

/**
 * Keeps that the person changed their word on the site whose answered card showed `domain`, asked at
 * `asked`: `confirmed` says that it is no portal, which the agent then fills as any site, and else
 * that it is one. The feed gets the card and the new answer again, so whatever reads the last card
 * reads this one. No turn may be at work.
 */
const changeAnswer = (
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
      yield* append(run.id, [{ ...last.card, at }]);
      yield* answerSite(application, { domain, asked: at, confirmed });
      return yield* settle(application, confirmed);
    });
    yield* sql.withTransaction(changing);
  });

/**
 * Keeps the person's answer on a site card, or the `change` of one they gave about a portal, with
 * the card that follows from it, so no turn starts between the two.
 */
export const keepSiteAnswer = (
  application: number,
  { change, ...given }: Parameters<typeof changeAnswer>[1] & { readonly change?: true },
) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const kept = change ? changeAnswer(application, given) : answerSite(application, given);
    yield* sql.withTransaction(Effect.andThen(kept, nextCard(application)));
  });
