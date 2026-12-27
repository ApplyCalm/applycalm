// Why the agent stopped, in the desktop's own words (its RunNotes.tsx) where they are true on a phone:
// they name no step that only the computer has, and no "here". A phone is not told which agent ran.
import type { TFunction } from "i18next";

/**
 * The words for `reason`, or for a next step that has not begun when there is none. A later computer
 * can send one this phone does not know.
 */
export function whyWords(t: TFunction, reason: string | null): string {
  if (reason === null) return t("run.endedWhy.notStarted");
  const words = new Map<string, string>([...agents(t), ...others(t)]);
  return words.get(reason) ?? t("job.why.unknown");
}

type Words = readonly (readonly [reason: string, words: string])[];

const agents = (t: TFunction): Words => [
  ["codexMissing", t("job.why.codexMissing")],
  ["codexVersion", t("run.endedWhy.codexVersion")],
  ["signedOut", t("run.endedWhy.signedOut")],
  ["signInLocked", t("run.endedWhy.signInLocked")],
  ["serverName", t("run.endedWhy.serverName")],
  ["homeChanged", t("job.why.homeChanged")],
  ["folderUnusable", t("run.endedWhy.folderUnusable")],
  ["accountFolderChanged", t("run.endedWhy.accountFolderChanged")],
  ["accountRemoved", t("run.endedWhy.accountRemoved")],
  ["modelNotListed", t("run.endedWhy.modelNotListed")],
  ["codexError", t("run.endedWhy.codexError")],
  ["tinyfishKey", t("job.why.tinyfishKey")],
  ["openCodeSearch", t("run.endedWhy.openCodeSearch")],
  ["openCodeFailed", t("run.endedWhy.openCodeFailed")],
  ["openCodeCleanup", t("errors.openCodeCleanup")],
  ["openCodeEffort", t("job.why.effort")],
  ["piFailed", t("run.endedWhy.piFailed")],
  ["piEffort", t("job.why.effort")],
  ["piLink", t("job.why.needsLink")],
  ["cliFailed", t("job.why.failed")],
  ["cliEffort", t("job.why.effort")],
  ["cliMissing", t("job.why.missing")],
  ["cliSignedOut", t("job.why.signedOut")],
  ["cliLink", t("job.why.needsLink")],
];

const others = (t: TFunction): Words => [
  ["stopped", t("job.why.stopped")],
  ["usageLimit", t("job.why.usageLimit")],
  ["byPerson", t("job.why.byPerson")],
  ["tookControl", t("run.endedWhy.tookControl")],
  ["otherApplication", t("job.why.otherApplication")],
  ["noCv", t("job.why.noCv")],
  ["excludedCv", t("run.endedWhy.excludedCv")],
  ["picturesUnsupported", t("run.endedWhy.picturesUnsupported")],
  ["postingClosed", t("feed.postingClosed")],
  ["notPublic", t("job.why.notPublic")],
  ["tabCrashed", t("job.why.tabCrashed")],
  ["noPage", t("run.endedWhy.noPage")],
  ["noResults", t("run.endedWhy.noPage")],
];
