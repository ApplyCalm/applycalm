// A made-up run in which Kiro asks the person before it acts, in the shapes of T3 Code's recordings
// of Kiro and of the code of 2.37.1.
import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { TestContext } from "node:test";
import type { RequestPermissionRequest, ToolCall } from "@agentclientprotocol/sdk";
import type { AskAnswer, AskPerson, HarnessAsk } from "../../src/asks.ts";
import { kiroAsks } from "../../src/cli/kiro-asks.ts";

export const YES: AskAnswer = { allowed: true };
export const NO: AskAnswer = { allowed: false };
export const picked = (optionId: string) => ({ outcome: { outcome: "selected", optionId } });
const refusal = (rejectionReason: string) => ({
  ...picked("reject"),
  _meta: { kiro: { rejectionReason } },
});
export const NOT_ALLOWED = refusal("The person did not allow this. Go on without it.");
export const OPTIONS: RequestPermissionRequest["options"] = [
  { optionId: "accept", name: "Allow", kind: "allow_once" },
  { optionId: "always-accept", name: "Always allow", kind: "allow_always" },
  { optionId: "reject", name: "Deny", kind: "reject_once" },
  { optionId: "always-reject", name: "Always deny", kind: "reject_always" },
];

interface Asked {
  readonly id?: string;
  readonly title?: string;
  /** What Kiro says of the request in its own words. */
  readonly kiro?: object | string;
  readonly options?: RequestPermissionRequest["options"];
}

/** A run's folder, and what the person sees and Kiro hears there. */
export function asking(t: TestContext, person: AskPerson = () => Promise.resolve(YES)) {
  const cwd = realpathSync(mkdtempSync(join(tmpdir(), "applycalm-kiro-asks-")));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const cards: HarnessAsk[] = [];
  const shown: AskPerson = (ask, gone, stands) => {
    cards.push(ask);
    return person(ask, gone, stands);
  };
  const asks = kiroAsks(shown, { ours: "applycalm-1a2b", cwd });
  /** Kiro says what a call is, and then asks for it by its id and title alone. */
  const says = (call: Omit<ToolCall, "toolCallId" | "title">, id = "call") =>
    asks.heard({ sessionUpdate: "tool_call", title: "Tool", ...call, toolCallId: id });
  const answer = ({ id = "call", title = "Tool", kiro, options = OPTIONS }: Asked) => {
    const toolCall = { toolCallId: id, status: "pending" as const, title };
    const request = {
      sessionId: "sess",
      toolCall,
      options,
      ...(kiro !== undefined && { _meta: { kiro } }),
    };
    return asks.answer(request, new AbortController().signal);
  };
  /** Kiro asks one of its own questions, by the request it has for them. */
  const question = (params: unknown) => asks.own?.[0]?.answer(params, new AbortController().signal);
  return {
    cwd,
    cards,
    says,
    answer,
    question,
    heard: asks.heard,
    at: (name: string) => join(cwd, name),
  };
}
type Asking = ReturnType<typeof asking>;

export const consent = (toolId: string, capability: string, resource: string) => ({
  toolId,
  consent: { capability, resource, askType: "implicit", workspaceRoot: "/made-up" },
  consentRound: 1,
});
export const runs = (command: string) => ({
  ...consent("run_command", "shell", command),
  command,
});

/** Kiro asks to change a file by `toolId`, with the input it said before. */
export function changing({ says, answer }: Asking, toolId: string, rawInput: object, id = "call") {
  says({ kind: "edit", status: "in_progress", rawInput }, id);
  return answer({ id, title: "Write File", kiro: consent(toolId, "fs_write", "letter.txt") });
}
