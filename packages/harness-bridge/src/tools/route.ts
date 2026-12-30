// The tools that find the way to apply (ARCHITECTURE §3.6 and §5): the route, and the site the
// person confirms. A change here is the owner's to read line by line (AGENTS.md, rule 28).
import { keptOff } from "@applycalm/browser-engine/guard/managed";
import { askSiteSeen, PortalSign } from "@applycalm/core/portal";
import {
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
    "Say how the person applies for this job, once you know: employer_site, on the employer's own site or its application system, with the address of the page that holds the application form; board_form, when you found no employer's page and the job board the job is on takes the application itself, with the address of the page that holds that form or opens it; board_only, when the job is on a job board only and the form cannot be filled there either; or email, when the posting asks for applications by email. Give the evidence in one or two sentences in the person's language, such as which pages link to the form: the person reads it as your words. Fails on employer_site and board_form with an address on a site that an organisation keeps you off, and while the person has a site question to answer.",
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
    "Ask the person about the site of the address you gave ac_route_propose, before anything goes into its fields: whether it is the employer's, or, for board_form, whether to fill the form on that job board. Name that address's host, such as apply.example.com. A person fills a government job portal by hand, so give portalSigns with each sign of one you saw on the site, in whatever language, and leave it out when you saw none. national_sign_in: the only way in to apply is a sign-in with a national digital identity, the login a country gives its people for public services; it is no sign when the form also opens without it or with an account of the site's own. national_number: the site asks for a national identity or citizen's number before it shows the form; a field for one inside the form is no sign. state_portal: the site says it is the state's, a ministry's or the public employment service's portal for the jobs of many employers; the careers page of one public employer, such as a hospital, a university or a city, is no such portal. ApplyCalm shows the person the address and answers at once: end your turn then. The person answers in the app, and their answer starts your next turn. Fails on a host that is not the host of the address you gave ac_route_propose with employer_site or board_form, on a site that an organisation keeps you off, and while the person has a site question to answer.",
  parameters: Schema.Struct({
    domain: Schema.String.check(Schema.isMaxLength(253)),
    portalSigns: Schema.optionalKey(Schema.Array(PortalSign)),
  }),
  success: Schema.Struct({ asked: Schema.Literal(true) }),
  failure: ToolFailure,
  failureMode: "return",
})
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false);

export const RouteToolkit = Toolkit.make(RouteTool, SiteTool);

const SAVED: { readonly saved: true } = { saved: true };
const ASKED: { readonly asked: true } = { asked: true };

const WAITING =
  "The person has not answered the site question yet. End your turn: their answer starts the next one.";
const NO_ADDRESS =
  "employer_site and board_form need the address of the page that holds the application form, or opens it.";
const NOT_ROUTED =
  "Name the host of the address you gave ac_route_propose, such as apply.example.com. Propose employer_site or board_form with that address first.";

const KEPT_OFF =
  "The organisation that set up ApplyCalm for the person keeps you off that site, so you cannot fill a form there and the person is not asked about it. Call ac_route_propose with board_only, and say in the evidence that the person fills that form themselves and at which address.";

/** A refusal the agent can act on, in words for it. Any other failure, such as a lost run, is a defect. */
const refusal = (error: unknown) => {
  if (error instanceof SiteAskOpen) return Effect.fail({ message: WAITING });
  if (error instanceof SiteNotRouted) return Effect.fail({ message: NOT_ROUTED });
  if (error instanceof RouteNeedsAddress) return Effect.fail({ message: NO_ADDRESS });
  return Effect.die(error);
};

/** Whether the agent is to fill a form on the page `route` names. */
const fills = ({ kind }: RouteProposal) => kind === "employer_site" || kind === "board_form";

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
          fills(route) && keptOff(route.url ?? "")
            ? Effect.fail({ message: KEPT_OFF })
            : kept(proposeRoute(run, route)).pipe(Effect.as(SAVED), Effect.catch(refusal)),
        // A site routed before the organisation named it asks for no yes that would change nothing.
        ac_site_confirm: ({ domain, portalSigns = [] }) =>
          keptOff(`https://${domain}`)
            ? Effect.fail({ message: KEPT_OFF })
            : kept(askSiteSeen(run, domain, portalSigns)).pipe(
                Effect.as(ASKED),
                Effect.catch(refusal),
              ),
      };
    }),
  );
