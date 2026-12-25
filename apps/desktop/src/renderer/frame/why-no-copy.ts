import type { TFunction } from "i18next";
import type { Listed } from "../preview/model.ts";

/** Why no copy of `job` can be made now to try another CV, or undefined when one can. */
export function whyNoCopy(
  t: TFunction,
  job: Pick<Listed, "forkable" | "postingClosed">,
): string | undefined {
  if (job.forkable) return undefined;
  return job.postingClosed === undefined ? t("fork.earlyNoCopy") : t("fork.closedNoCopy");
}
