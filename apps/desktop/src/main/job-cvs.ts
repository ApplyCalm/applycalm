// The CVs an application's cards show: the person's own, and any they removed since that the
// application names, so its card keeps that CV's name.
import { everyCv, listCvs } from "@applycalm/core/cvs";
import { languageAsCode } from "@applycalm/core/languages";
import type { StoredRun } from "@applycalm/core/runs";
import { Effect } from "effect";

export const cvsOfJob = (runs: readonly StoredRun[]) =>
  Effect.gen(function* () {
    const saved = new Set((yield* listCvs).map((cv) => cv.id));
    const named = new Set(
      runs.flatMap((run) => run.events).flatMap((event) => ("cv" in event ? [event.cv] : [])),
    );
    return (yield* everyCv)
      .filter(({ id }) => saved.has(id) || named.has(id))
      .map(({ id, name, language, title }) => ({
        id: String(id),
        name,
        language: languageAsCode(language),
        title,
        ...(saved.has(id) ? {} : { removed: true as const }),
      }));
  });
