// What the feed, the record and a screen reader say of a helper, by how it stands.
import type { TFunction } from "i18next";
import { duration, type Locale } from "../format.ts";
import type { HelperRow } from "../preview/helper-row.ts";
import { sharingWords } from "../settings/providers/provider-words.ts";

const NO_BREAK = String.fromCharCode(160);

/** What the line calls the helper, by who asked it. */
export const askerOf = (t: TFunction, { forPerson }: HelperRow): string =>
  forPerson ? t("feed.helper.yours") : t("feed.helper.name");

export const taskOf = (t: TFunction, { task }: HelperRow): string =>
  task ?? t("feed.helper.noTask");

/** What the helper ended with: its answer, or why it has none where the app kept that. */
export function answerOf(t: TFunction, { result, why }: HelperRow): string | undefined {
  if (result !== undefined || why === undefined) return result;
  const words = {
    outOfTime: t("feed.helper.outOfTime"),
    noAnswer: t("feed.helper.noAnswer"),
    notReady: t("feed.helper.notReady"),
    providerChanged: t("feed.helper.providerChanged"),
    siteTakenBack: t("feed.helper.siteTakenBack"),
  };
  return words[why];
}

interface AskWords {
  readonly who: string | undefined;
  readonly place: string | null;
  readonly moved?: string;
  readonly covers: string;
}

/** The words over Allow: who gets the details, Codex's place where it is not OpenAI, and what a yes covers. */
export function askWords(t: TFunction, { agent, sends }: HelperRow): AskWords {
  if (sends === undefined)
    return { who: agent && sharingWords(t, agent), place: null, covers: t("feed.helper.askOnce") };
  const { place, moved } = sends;
  return {
    who: place === null ? t("feed.helper.toOpenAi") : t("feed.helper.toPlace"),
    place,
    ...(moved && { moved: t("feed.helper.moved") }),
    covers: t("feed.helper.askCodex"),
  };
}

/** How the helper stands and for how long, as a run's line says it of the agent. */
export function standingOf(t: TFunction, { state, seconds }: HelperRow, locale: Locale): string {
  if (state === "appClosed") return t("feed.helper.stoppedWithApp");
  if (state === "unknown") return t("feed.helper.unknown");
  if (state === "asking") return t("feed.helper.asking");
  if (state === "declined") return t("feed.helper.declined");
  if (seconds === null)
    return state === "working" ? t("feed.helper.workingNow") : t("feed.helper.notStarted");
  // The line can wrap, and must not part a number from its unit.
  const time = { duration: duration(seconds, locale).replaceAll(/\s/gu, NO_BREAK) };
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
  if (helper.state === "working" || helper.state === "asking") return undefined;
  if (helper.state === "finished") return t("announce.helperFinished", { task });
  return helper.state === "failed"
    ? t("announce.helperFailed", { task })
    : t("announce.helperStopped", { task });
}
