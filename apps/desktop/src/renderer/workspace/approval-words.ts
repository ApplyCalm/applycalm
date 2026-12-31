// The words of a request the agent makes before it acts, in a run with the person's own setup
// (ARCHITECTURE §3.3): what its card asks, and the line it leaves once it is over.
import type { ApprovalAnswer } from "@applycalm/core/run-events";
import type { HarnessAsk } from "@applycalm/harness-bridge/asks";
import type { TFunction } from "i18next";
import { count, isolated, type Locale } from "../format.ts";
import type { ApprovalItem } from "./approval-item.ts";
import { plainName } from "./approval-text.ts";
import { applicationName } from "./looked-words.ts";

/** The heading of the card that waits. */
export function approvalTitle(t: TFunction, ask: HarnessAsk, locale: Locale): string {
  if (ask.kind === "files") return t("approval.files");
  if (ask.kind === "permissions") return t("approval.permissions");
  if (ask.kind === "server")
    return ask.builtIn ? t("approval.builtIn", { name: ask.server }) : t("approval.server");
  if (ask.kind === "questions") return t("approval.questions");
  if (ask.kind === "application") return t("approval.application");
  if (ask.kind === "message") return t("approval.sendsMessage");
  if (ask.kind === "copy") return t("approval.copy");
  if (ask.kind === "cvBack") return t("approval.cvBack");
  if (ask.kind === "steps")
    return ask.steps.length > 1
      ? t("approval.stepsMany", { number: count(ask.steps.length, locale) })
      : t("approval.steps");
  if (ask.command === undefined) return t("approval.site");
  return ask.into === undefined ? t("approval.command") : t("approval.typing");
}

/** What the person has to know before they answer a tool's request, where it does not show there. */
export function approvalNote(
  t: TFunction,
  { lasts, note, server }: Extract<HarnessAsk, { kind: "server" }>,
): string | undefined {
  if (lasts) return t("approval.skillLasts");
  if (note === "undoesTurn") return t("approval.undoesTurn", { name: server });
  return note === "inputUnsaid" ? t("approval.inputUnsaid") : undefined;
}

/**
 * The application a suggestion or a message was about, by the names the run or the person still has
 * of it.
 */
function namedIn(t: TFunction, { job, added, to }: ApprovalItem): string | undefined {
  const names = added ?? to ?? job;
  return names && applicationName(t, names);
}

function askedWords(t: TFunction, item: ApprovalItem): string {
  const { asks, server } = item;
  if (asks === "command") return t("approval.askedCommand");
  if (asks === "files") return t("approval.askedFiles");
  if (asks === "permissions") return t("approval.askedPermissions");
  if (asks === "questions") return t("approval.askedQuestions");
  if (asks === "steps") return t("approval.askedSteps");
  if (asks === "application")
    return namedIn(t, item) === undefined
      ? t("approval.askedApplication")
      : t("approval.askedApplicationNamed");
  if (asks === "message")
    return item.to === undefined ? t("approval.askedMessage") : t("approval.askedMessageNamed");
  if (asks === "copy")
    return item.added === undefined ? t("approval.askedCopy") : t("approval.askedCopyNamed");
  if (asks === "cvBack")
    return item.to === undefined ? t("approval.askedCvBack") : t("approval.askedCvBackNamed");
  return server === undefined
    ? t("approval.server")
    : t("approval.askedServer", { server: isolated(plainName(server)) });
}

const suggestionOutcomes = (t: TFunction): Record<ApprovalAnswer, string> => ({
  allowed: t("approval.added"),
  refused: t("approval.notAdded"),
  unanswered: t("approval.unansweredAdd"),
  overtaken: t("approval.addFailed"),
});

const messageOutcomes = (t: TFunction): Record<ApprovalAnswer, string> => ({
  allowed: t("approval.sent"),
  refused: t("approval.notSent"),
  unanswered: t("approval.unansweredSend"),
  overtaken: t("approval.sendFailed"),
});

const copyOutcomes = (t: TFunction): Record<ApprovalAnswer, string> => ({
  allowed: t("approval.copied"),
  refused: t("approval.notCopied"),
  unanswered: t("approval.unansweredCopy"),
  overtaken: t("approval.copyFailed"),
});

const cvBackOutcomes = (t: TFunction): Record<ApprovalAnswer, string> => ({
  allowed: t("approval.usedThere"),
  refused: t("approval.notUsedThere"),
  unanswered: t("approval.unansweredCvBack"),
  overtaken: t("approval.cvBackFailed"),
});

function outcomeWords(t: TFunction, { asks, answer }: ApprovalItem): string | undefined {
  if (answer === undefined) return undefined;
  if (asks === "application") return suggestionOutcomes(t)[answer];
  if (asks === "message") return messageOutcomes(t)[answer];
  if (asks === "copy") return copyOutcomes(t)[answer];
  if (asks === "cvBack") return cvBackOutcomes(t)[answer];
  if (asks === "questions")
    return answer === "allowed" ? t("approval.answered") : t("approval.notAnswered");
  if (answer === "allowed") return t("approval.allowed");
  if (answer === "overtaken")
    return asks === "steps" ? t("approval.pageChanged") : t("approval.overtaken");
  if (answer === "unanswered") return t("approval.unanswered");
  return asks === "steps" ? t("approval.refusedSteps") : t("approval.refused");
}

/** What a request that is over asked, and what came of it, where the feed keeps that. */
export const approvalLine = (t: TFunction, item: ApprovalItem) => ({
  asked: askedWords(t, item),
  named: namedIn(t, item),
  outcome: outcomeWords(t, item),
});

/** What the entry says as one line: its card's heading while it waits, else how it ended. */
export function approvalWords(t: TFunction, item: ApprovalItem, locale: Locale): string {
  if (item.waiting !== undefined) return approvalTitle(t, item.waiting.ask, locale);
  const { asked, named, outcome } = approvalLine(t, item);
  const said = named === undefined ? asked : `${asked} ${named}`;
  return outcome === undefined ? said : `${said}. ${outcome}`;
}
