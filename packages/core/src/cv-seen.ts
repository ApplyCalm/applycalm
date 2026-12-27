// The mark of a CV as a phone shows it, which each change from there names, so that nothing is saved
// over a change the person has not seen (ARCHITECTURE §8).
import { createHash } from "node:crypto";
import { Effect } from "effect";
import { cvMark } from "./cv-fingerprint.ts";
import { originalOf } from "./cv-originals.ts";
import { CvNotFound, listCvs } from "./cvs.ts";

/**
 * The mark of CV `id`: its name, all it prints, and the person's own file with whether that goes.
 * Run it in the transaction of the change that needs it.
 */
export const cvSeen = (id: number) =>
  Effect.gen(function* () {
    const cv = (yield* listCvs).find((one) => one.id === id);
    if (cv === undefined) return yield* new CvNotFound({ id });
    const own = yield* originalOf(id);
    const file = own && [own.name, own.digest, own.goes];
    const seen = JSON.stringify([cv.name, yield* cvMark(id, []), file]);
    return createHash("sha256").update(seen).digest("hex");
  });
