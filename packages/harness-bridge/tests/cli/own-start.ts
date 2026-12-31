// What a stand-in agent was asked in a turn with the person's own setup, and a person who answers.
import assert from "node:assert/strict";
import { Schema } from "effect";
import type { AskPerson, HarnessAsk } from "../../src/asks.ts";
import type { withTool } from "./tool.ts";

const readAsked = Schema.decodeUnknownSync(
  Schema.fromJsonString(
    Schema.Struct({ method: Schema.String, params: Schema.optionalKey(Schema.Unknown) }),
  ),
);
const readNew = Schema.decodeUnknownSync(
  Schema.Struct({
    cwd: Schema.String,
    mcpServers: Schema.Array(Schema.Struct({ name: Schema.String })),
    _meta: Schema.optionalKey(Schema.Unknown),
  }),
);

type Tool = Parameters<Parameters<typeof withTool>[1]>[0];

/** The parameters of each request for `method` in the turn. */
export async function sent(tool: Tool, method: string) {
  const lines = (await tool.kept("asked"))
    .trim()
    .split("\n")
    .map((line) => readAsked(line));
  return lines.filter((line) => line.method === method).map(({ params }) => params);
}

export async function started(tool: Tool) {
  const [params] = await sent(tool, "session/new");
  const { cwd, mcpServers, _meta } = readNew(params);
  assert.equal(mcpServers.length, 1);
  return { cwd, _meta, ours: mcpServers[0]?.name ?? "" };
}

/** A person who says yes or no to every card, and the cards they saw. */
export const saying = (allowed: boolean) => {
  const cards: HarnessAsk[] = [];
  const asks: AskPerson = (ask) => {
    cards.push(ask);
    return Promise.resolve({ allowed });
  };
  return { cards, asks };
};
