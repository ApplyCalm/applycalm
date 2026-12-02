// The tools that find the way to apply (ARCHITECTURE §3.6 and §5): the route, and the site the
// person confirms. A change here is the owner's to read line by line (AGENTS.md, rule 28).
import { isRestricted } from "@applycalm/browser-engine/guard/restricted";
import {
  askSite,
  proposeRoute,
  RouteNeedsAddress,
  RouteProposal,
  SiteAskOpen,
  SiteNotRouted,
} from "@applycalm/core/runs";
import { Effect, Schema } from "effect";
import { Tool, Toolkit } from "effect/ai";
import { SqlClient } from "effect/sql";

/** Why the tool did nothing, in words the agent can act on. */
const ToolFailure = Schema.Struct({ message: Schema.String });

// It changes the application, so it is not read-only. Codex asks, and ApplyCalm allows its own server.
const RouteTool = Tool.make("ac_route_propose", {
  description:
    "Say how the person applies for this job, once you know: employer_site, on the employer's own site or its application system, with the address of the page that holds the application form; board_only, when you found no employer's page and the job is on a job board only; or email, when the posting asks for applications by email. Give the evidence in one or two sentences in the person's language, such as which pages link to the form: the person reads it as your words. Fails on an address on a restricted site (LinkedIn, Indeed), and while the person has a site question to answer.",
  parameters: RouteProposal,
  success: Schema.Struct({ saved: Schema.Literal(true) }),
  failure: ToolFailure,
  failureMode: "return",
})
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false);

// It asks the person, so it is not read-only. The person's answer, not this call, confirms the site.
const SiteTool = Tool.make("ac_site_confirm", {
  description:
    "Ask the person whether the site of the address you gave ac_route_propose is the employer's, before anything goes into its fields. Name that address's host, such as apply.example.com. ApplyCalm shows the person the address and answers at once: end your turn then. The person answers in the app, and their answer starts your next turn. Fails on a host that is not the host of the employer's page you gave ac_route_propose, and while the person has a site question to answer.",
  parameters: Schema.Struct({ domain: Schema.String.check(Schema.isMaxLength(253)) }),
  success: Schema.Struct({ asked: Schema.Literal(true) }),
  failure: ToolFailure,
  failureMode: "return",
})
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false);

export const RouteToolkit = Toolkit.make(RouteTool, SiteTool);

const SAVED: { readonly saved: true } = { saved: true };
const ASKED: { readonly asked: true } = { asked: true };

const RESTRICTED =
  "That address is on a restricted site, LinkedIn or Indeed, where ApplyCalm does not apply. Look for the employer's own page, or propose board_only.";
const WAITING =
  "The person has not answered the site question yet. End your turn: their answer starts the next one.";
const NO_ADDRESS =
  "A route on the employer's site needs the address of the page that holds the application form.";
const NOT_ROUTED =
  "Name the host of the employer's page you gave ac_route_propose, such as apply.example.com. Propose the route with that page first.";

const hostOf = (address: string) => URL.parse(address)?.hostname ?? "";

/** A refusal the agent can act on, in words for it. Any other failure, such as a lost run, is a defect. */
const refusal = (error: unknown) => {
  if (error instanceof SiteAskOpen) return Effect.fail({ message: WAITING });
  if (error instanceof SiteNotRouted) return Effect.fail({ message: NOT_ROUTED });
  if (error instanceof RouteNeedsAddress) return Effect.fail({ message: NO_ADDRESS });
  return Effect.die(error);
};

/**
 * The handlers for run `run`, on the SQLite file the server opened. A run that is gone is a defect,
 * since the server lives only as long as its run.
 */
export const routeHandlers = (run: number) =>
  RouteToolkit.toLayer(
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const kept = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
        effect.pipe(Effect.provideService(SqlClient.SqlClient, sql));
      return {
        ac_route_propose: (route) =>
          route.kind === "employer_site" && isRestricted(hostOf(route.url ?? ""))
            ? Effect.fail({ message: RESTRICTED })
            : kept(proposeRoute(run, route)).pipe(Effect.as(SAVED), Effect.catch(refusal)),
        ac_site_confirm: ({ domain }) =>
          kept(askSite(run, domain)).pipe(Effect.as(ASKED), Effect.catch(refusal)),
      };
    }),
  );
