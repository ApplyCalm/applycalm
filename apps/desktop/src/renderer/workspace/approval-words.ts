// The words of a request the agent makes before it acts, in a run with the person's own setup
// (ARCHITECTURE §3.3): what its card asks, and the line it leaves once it is over.
import type { HarnessAsk } from "@applycalm/harness-bridge/asks";
import type { TFunction } from "i18next";
import { count, isolated, type Locale } from "../format.ts";
import type { ApprovalItem } from "./approval-item.ts";
import { plainName } from "./approval-text.ts";

/** The heading of the card that waits. */
export function approvalTitle(t: TFunction, ask: HarnessAsk, locale: Locale): string {
  if (ask.kind === "files") return t("approval.files");
  if (ask.kind === "permissions") return t("approval.permissions");
  if (ask.kind === "server") return t("approval.server");
  if (ask.kind === "questions") return t("approval.questions");
  if (ask.kind === "application") return t("approval.application");
  if (ask.kind === "steps")
    return ask.steps.length > 1
      ? t("approval.stepsMany", { number: count(ask.steps.length, locale) })
      : t("approval.steps");
  if (ask.command === undefined) return t("approval.site");
  return ask.into === undefined ? t("approval.command") : t("approval.typing");
}

function askedWords(t: TFunction, { asks, server }: ApprovalItem): string {
  if (asks === "command") return t("approval.askedCommand");
  if (asks === "files") return t("approval.askedFiles");
  if (asks === "permissions") return t("approval.askedPermissions");
  if (asks === "questions") return t("approval.askedQuestions");
  if (asks === "steps") return t("approval.askedSteps");
  if (asks === "application") return t("approval.askedApplication");
  return server === undefined
    ? t("approval.server")
    : t("approval.askedServer", { server: isolated(plainName(server)) });
}

function outcomeWords(t: TFunction, { asks, answer }: ApprovalItem): string | undefined {
  if (answer === undefined) return undefined;
  if (asks === "questions")
    return answer === "allowed" ? t("approval.answered") : t("approval.notAnswered");
  if (asks === "application" && answer !== "unanswered")
    return answer === "allowed" ? t("approval.added") : t("approval.notAdded");
  if (answer === "allowed") return t("approval.allowed");
  if (answer === "overtaken")
    return asks === "steps" ? t("approval.pageChanged") : t("approval.overtaken");
  if (answer === "unanswered") return t("approval.unanswered");
  return asks === "steps" ? t("approval.refusedSteps") : t("approval.refused");
}

/** What a request that is over asked, and what came of it, where the feed keeps that. */
export const approvalLine = (t: TFunction, item: ApprovalItem) => ({
  asked: askedWords(t, item),
  outcome: outcomeWords(t, item),
});

/** What the entry says as one line: its card's heading while it waits, else how it ended. */
export function approvalWords(t: TFunction, item: ApprovalItem, locale: Locale): string {
  if (item.waiting !== undefined) return approvalTitle(t, item.waiting.ask, locale);
  const { asked, outcome } = approvalLine(t, item);
  return outcome === undefined ? asked : `${asked}. ${outcome}`;
}
