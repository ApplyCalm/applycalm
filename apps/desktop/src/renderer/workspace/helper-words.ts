// What the feed, the record and a screen reader say of a helper, by how it stands.
import type { TFunction } from "i18next";
import { duration, type Locale } from "../format.ts";
import type { HelperRow } from "../preview/model.ts";

export const taskOf = (t: TFunction, { task }: HelperRow): string =>
  task ?? t("feed.helper.noTask");

/** How the helper stands and for how long, as a run's line says it of the agent. */
export function standingOf(t: TFunction, { state, seconds }: HelperRow, locale: Locale): string {
  if (state === "appClosed") return t("feed.helper.stoppedWithApp");
  if (seconds === null) return t("feed.helper.workingNow");
  const time = { duration: duration(seconds, locale) };
  if (state === "working") return t("feed.helper.working", time);
  if (state === "finished") return t("feed.helper.finished", time);
  if (state === "failed") return t("feed.helper.failed", time);
  return state === "byPerson"
    ? t("feed.helper.stoppedByYou", time)
    : t("feed.helper.stoppedWithRun", time);
}

/** What a screen reader hears of the helper's end, its task made `brief`, or undefined while it works. */
export function helperEnd(
  t: TFunction,
  helper: HelperRow,
  brief: (text: string) => string,
): string | undefined {
  const task = brief(taskOf(t, helper));
  if (helper.state === "working") return undefined;
  if (helper.state === "finished") return t("announce.helperFinished", { task });
  return helper.state === "failed"
    ? t("announce.helperFailed", { task })
    : t("announce.helperStopped", { task });
}
