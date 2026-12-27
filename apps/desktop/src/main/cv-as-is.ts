// The CV the person said to send as it is, chosen from a list of jobs (ARCHITECTURE §7, step 2). It
// goes the way of an approved CV with no change, so no turn runs and no card waits.
import { originalOf } from "@applycalm/core/cv-originals";
import { choiceAhead } from "@applycalm/core/job-yes";
import { sinceCard } from "@applycalm/core/page-waits";
import { runsOf } from "@applycalm/core/runs";
import { keepTailoring } from "@applycalm/core/tailor";
import type { FontFile, PrintableCv } from "@applycalm/resume-engine/print";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import type { i18n } from "i18next";
import { waitingCard } from "./cv-approval.ts";
import { approveCv, type TailoredFiles } from "./cv-approve.ts";

/**
 * Sends the CV of an application as it is where the person said so. It `waits` where the person
 * is to read its card, and where another start of the application's is sending it.
 */
export type SendsAsIs = (application: number) => Promise<"approved" | "waits" | undefined>;

/** The CV card as the person's yes answers it, or nothing where the agent is to work on the CV. */
const cardAhead = (application: number, messages: i18n) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const reading = Effect.gen(function* () {
      const runs = yield* runsOf(application);
      const last = runs.at(-1);
      const [chosen] = sinceCard(runs);
      if (chosen?.kind !== "cvChoice" || chosen.ahead !== "asIs" || last === undefined)
        return undefined;
      const yes = yield* choiceAhead(application);
      yield* keepTailoring(last.id, []);
      const card = yield* waitingCard(chosen.cv, [], messages);
      const own = (yield* originalOf(chosen.cv))?.goes === true;
      // A CV that changed since the yes waits on its card, for the person to read.
      const stands = yes !== undefined && "cv" in yes && card !== null;
      return { revision: stands ? card.revision : undefined, own };
    });
    // Of two starts at once the first keeps the card, as it does the changes of a turn.
    return yield* Effect.catchTag(sql.withTransaction(reading), "TailoringKept", () =>
      Effect.succeed({ revision: undefined, own: false }),
    );
  });

export const sendsAsIs =
  (
    files: TailoredFiles,
    print: (cv: PrintableCv, fonts: readonly FontFile[]) => Promise<Uint8Array>,
  ): SendsAsIs =>
  async (application) => {
    const card = await files.workspace(cardAhead(application, files.messages));
    if (card === undefined) return undefined;
    const { revision, own } = card;
    if (revision === undefined) return "waits";
    const request = { application: String(application), kept: [], revision, own };
    return (await approveCv(files, request, print)) === true ? "approved" : "waits";
  };
