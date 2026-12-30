// What an agent asks the person before it acts, and how that can end, as a run keeps it
// (ARCHITECTURE §3.3 and §3.6).
import { Schema } from "effect";

/**
 * What the agent of a run with the person's own setup asks before it acts: to run a command, change
 * files, use folders or the network, use a tool of the person's own MCP server, or have words of
 * theirs.
 */
export const ApprovalKind = Schema.Literals([
  "command",
  "files",
  "permissions",
  "server",
  "questions",
  // Steps in the page, which ApplyCalm asks about itself, with any agent (step-modes.ts).
  "steps",
  // A new application the agent proposes, which ApplyCalm asks about itself too.
  "application",
  // A message it wrote for the agent of another application.
  "message",
  // A copy of its own application, to try another CV.
  "copy",
  // The CV of its application, which is a copy, for use in the original.
  "cvBack",
]);
export type ApprovalKind = typeof ApprovalKind.Type;

/** The job of a new application the agent suggested. */
export const SuggestedJob = Schema.Struct({ company: Schema.String, role: Schema.String });
export type SuggestedJob = typeof SuggestedJob.Type;

/**
 * The person's yes or no to a request, or that its turn ended or took it back before either. A yes
 * is `overtaken` when the files or the page had changed since, or when what it was to add, send, copy
 * or use elsewhere could not be kept, and the agent heard no.
 */
export const ApprovalAnswer = Schema.Literals(["allowed", "refused", "unanswered", "overtaken"]);
export type ApprovalAnswer = typeof ApprovalAnswer.Type;
