// The tool that gives the tab to the person (ARCHITECTURE §3.6 and §4.3), which ends a fill turn,
// or a job link's first turn that only the person can get further.
// A change here is the owner's to read line by line (AGENTS.md, rule 28). Claude chose its words
// while the owner was away (PROGRESS, Questions 14 and 15).
import { handOff } from "@applycalm/core/fill";
import { handOffPortal } from "@applycalm/core/portal";
import { PauseReason } from "@applycalm/core/run-events";
import { Effect, Schema } from "effect";
import { Tool, Toolkit } from "effect/ai";
import { SqlClient } from "effect/sql";

// It changes the application, so it is not read-only. It submits nothing: the person does that.
const Handoff = Tool.make("ac_handoff", {
  description:
    "Stop and give the tab to the person, with why and your words to them in their language, one to three sentences on what they do next. ready_to_submit: every field you can fill is filled and the CV attached where the form takes one, so the person reads the form and presses Submit themselves. captcha_or_verification: the page asks to prove a person is there. login_required: the site asks the person to sign in or make an account. government_portal: the form is on a government job portal, which the person fills by hand, so give this before you type anything, and ApplyCalm asks them about it. Two signs make a site one, in whatever language. The first is a way in to the form that is only a sign-in with a national digital identity, the login a country gives its people for public services, or a national identity number the site wants before it shows the form. The second is a page on a government's own address, such as one under gov, that says it is the state's, a ministry's or the public employment service's portal for the jobs of many employers; the careers page of one public employer, such as a hospital, a university or a city, is no such portal. When notPortal is true in the data, the person said that the site is none, so never give this there: give login_required at its sign-in. unknown_question: the form asks for something only the person can give that a question card cannot take, such as a file other than the CV; ask any other question with ac_ask_user. sensitive_field: a field asks for a government ID, a date of birth, bank details or a password. button_needs_human: the form goes on only after a button ApplyCalm refused to press, such as Next, or opens only from a button on the job's posting, such as Apply. site_not_confirmed: the form, the frame it is in, or the page it goes on at, is on a site the person has not confirmed, such as another host, or a confirmed host on another scheme or port, except https on port 443 when the last form the person confirmed on that host is plain http on port 80. ApplyCalm shows the person your words and answers at once: end your turn then.",
  parameters: Schema.Struct({
    // A portal is kept as a site to ask about, with its card, so the feed needs no new reason.
    reason: Schema.Literals([...PauseReason.literals, "government_portal"]),
    message: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(1000)),
  }),
  success: Schema.Struct({ handedOver: Schema.Literal(true) }),
})
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false);

export const HandoffToolkit = Toolkit.make(Handoff);

// The first turn fills nothing, so it hands over only what keeps it from reading the job.
const FirstHandoff = Tool.make("ac_handoff", {
  description:
    "Stop and give the tab to the person, when only they can get you further, with why and your words to them in their language, one or two sentences on what they do there before they hand the tab back. login_required: the site shows the job, or how to apply for it, only to someone who signed in. captcha_or_verification: the page asks to prove a person is there. button_needs_human: the page shows a box only the person can answer. ApplyCalm shows the person your words and answers at once: end your turn then. Their Hand back starts your next turn.",
  parameters: Schema.Struct({
    reason: Schema.Literals(["login_required", "captcha_or_verification", "button_needs_human"]),
    message: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(1000)),
  }),
  success: Schema.Struct({ handedOver: Schema.Literal(true) }),
})
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false);

export const FirstHandoffToolkit = Toolkit.make(FirstHandoff);

interface Handed {
  readonly reason: PauseReason | "government_portal";
  readonly message: string;
}

const HANDED_OVER: { readonly handedOver: true } = { handedOver: true };

/**
 * The handler for run `run`, on the SQLite file the server opened. Once the handoff is kept it
 * calls `handedOver`, so the app gives the person the tab while the agent's turn ends. A run that
 * ended or is gone is a defect, since the server lives only as long as its run.
 */
const handing = (
  run: number,
  handedOver: () => void,
  site: () => string | undefined = () => undefined,
) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    return {
      ac_handoff: ({ reason, message }: Handed) =>
        (reason === "government_portal"
          ? handOffPortal(run, message)
          : handOff(run, { reason, message, site: site() })
        ).pipe(
          Effect.provideService(SqlClient.SqlClient, sql),
          Effect.tap(() => Effect.sync(handedOver)),
          Effect.as(HANDED_OVER),
          Effect.orDie,
        ),
    };
  });

/** The handler of a fill turn's handoff. */
export const handoffHandlers = (run: number, handedOver: () => void) =>
  HandoffToolkit.toLayer(handing(run, handedOver));

/** What the app is told of, and asked, when a first turn gives the person the tab. */
export interface FirstHandoffCalls {
  readonly handedOver: () => void;
  /** The host the tab is on, which the person sees with the agent's words. */
  readonly site: () => string | undefined;
}

/** The handler of a first turn's handoff. */
export const firstHandoffHandlers = (run: number, { handedOver, site }: FirstHandoffCalls) =>
  FirstHandoffToolkit.toLayer(handing(run, handedOver, site));
