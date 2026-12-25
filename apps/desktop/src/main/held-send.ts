// The person's Send it on a form the guard held (held-lines.ts), as the page or a phone asks for it.
import { noOtherSent } from "@applycalm/core/fork-hold";
import { Effect } from "effect";
import type { HeldSend } from "../shared/job.ts";
import { type Asker, Refused, THE_PAGE } from "./asker.ts";
import type { JobServices } from "./job-ipc.ts";

type Services = Pick<JobServices, "changed" | "workspace"> & {
  readonly held: Pick<JobServices["held"], "send">;
};

/**
 * Sends the form, unless another application for the same job was sent and the person was not told
 * of it: the page then shows its notice. The page reads what became of the form, a phone hears it.
 */
export async function sentIt(
  { held, changed, workspace }: Services,
  { application, form }: HeldSend,
  asker: Asker,
): Promise<void> {
  const id = Number(application);
  const alone = await workspace(
    noOtherSent(id).pipe(
      Effect.as(true),
      Effect.catchTag("OtherSent", () => Effect.succeed(false)),
    ),
  );
  if (!alone) changed(id);
  const went = alone && (await held.send(id, form, asker.holds));
  if (!went && asker !== THE_PAGE) throw new Refused("This form cannot go now.");
}
