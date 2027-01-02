// What the phone says of a new CV from a file: who gets its text, why the AI brought nothing, and why
// the computer did not take the file.
import type { CvReader, ImportNow } from "@applycalm/core/phone-link/cv-import";
import type { TFunction } from "i18next";
import AGENTS from "../../agent-names.json" with { type: "json" };
import type { Language } from "../../languages.ts";
import type { NewCvTold } from "../../jobs/new-cv.ts";
import { LOCALE } from "../../when.ts";
import { MOST_MB } from "../cv/file-words.ts";
import { AI_TROUBLE, type Now, resetWords } from "../finds/look-words.ts";
import { vendorOf } from "../finds/job-words.ts";

type WithFile = Extract<ImportNow, { readonly kind: "file" }>;

/** Who gets the text of the file at the press, and that it may cost something. What the person typed
 * for the AI's own tool can name any provider, so then this names none. */
export function goesToWords(t: TFunction, agent: CvReader): string {
  const name = AGENTS.names[agent.provider];
  const vendor = agent.own ? undefined : vendorOf(agent);
  if (agent.provider === "codex" && !agent.own) return t("newCv.goesTo.codex", { name });
  const goes =
    vendor === undefined
      ? t("newCv.goesTo.settings", { name })
      : t("newCv.goesTo.vendor", { vendor, name });
  const charges = agent.provider === "pi" || agent.provider === "opencode";
  return charges ? [goes, t("newCv.goesTo.charges")].join(" ") : goes;
}

/** When the AI began, by the time of day. */
export const startedAt = (t: TFunction, since: string, language: Language): string =>
  t("finds.startedAt", {
    time: new Intl.DateTimeFormat(LOCALE[language], {
      hour: "numeric",
      minute: "2-digit",
    }).format(Date.parse(since)),
  });

interface Ended {
  readonly title: string;
  readonly help: string;
  /** The person has to do something at the computer first. */
  readonly there?: true;
}

/** Why the last run brought nothing, and what the person does then. A later computer can send a word
 * this phone does not know. */
export function endedWords(
  t: TFunction,
  { why, resetsAt }: NonNullable<WithFile["ended"]>,
  now: Now,
): Ended {
  const then = t("newCv.then");
  if (why === "nothing") return { title: t("newCv.nothing"), help: t("newCv.nothingHelp") };
  if (why === "failed") return { title: t("newCv.failed"), help: t("newCv.failedHelp") };
  if (why === "agentChanged")
    return { title: t("newCv.agentChanged"), help: t("newCv.agentChangedHelp") };
  if (why === "provider")
    return { title: t("newCv.provider"), help: t("newCv.providerHelp"), there: true };
  if (why === "usageLimit") {
    const help = [resetWords(t, resetsAt ?? null, now), then].join(" ");
    return { title: t("finds.limitTitle"), help };
  }
  const trouble = AI_TROUBLE.get(why);
  if (trouble === "signedOut")
    return {
      title: t("finds.end.signedOut"),
      help: [t("finds.end.signIn"), then].join(" "),
      there: true,
    };
  if (trouble === "missing")
    return { title: t("finds.end.missing"), help: t("newCv.missingHelp"), there: true };
  if (trouble === "setup")
    return { title: t("finds.end.setup"), help: t("newCv.setupHelp"), there: true };
  const title = trouble === "failed" ? t("finds.end.failed") : t("finds.end.stopped");
  return { title, help: t("newCv.stoppedHelp") };
}

/** Why the computer did not take the file, over the button that picks one again. */
export function whyNoNewFile(t: TFunction, told: NewCvTold | undefined): string | undefined {
  if (told === "fileTooBig") return t("cvs.file.tooBig", { size: MOST_MB });
  if (told === "fileNotCv") return t("cvs.file.notCv");
  if (told === "fileUnopened") return t("cvs.file.unopened");
  if (told === "filePictures") return t("newCv.pictures");
  if (told === "fileUnread") return t("cvs.file.unread");
  if (told === "fileStopped") return t("cvs.file.stopped");
  if (told === "fileCut") return t("cvs.file.cut");
  if (told === "fileBusy") return t("newCv.busy");
  return told === "fileNotKept" ? t("newCv.notKept") : undefined;
}

/** What to say of any other press, over the page. */
export function toldWords(t: TFunction, told: NewCvTold | undefined): string | undefined {
  if (told === "lost") return t("newCv.told.lost");
  if (told === "notArrived") return t("finds.notArrived");
  if (told === "notTaken") return t("finds.notTaken");
  if (told === "changedSince") return t("newCv.told.changedSince");
  if (told === "agentChanged") return t("newCv.agentChangedHelp");
  return told === "runStopped" ? t("newCv.told.stopped") : undefined;
}
