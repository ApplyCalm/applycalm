// The cards for what OpenCode asks with the person's own setup (ARCHITECTURE §3.3, "User override").
// The shapes are those of 2.7.0. The owner reads every change to this file line by line (rule 28).
import type * as acp from "@agentclientprotocol/sdk";
import { Option, Schema } from "effect";
import type { AcpCard, CardOf } from "../acp/asks.ts";
import { placeOf, type Places } from "../acp/file-cards.ts";
import type { HarnessAsk } from "../asks.ts";
import { fileCard } from "./file-cards.ts";

// ApplyCalm's own tools ask the person themselves where they have to.
const OURS = "applycalm_ac_";
// A question of OpenCode's own reaches nobody here. It hears so and goes on, or asks in its reply.
const isUnasked = (name: string) => name.startsWith(OURS) || name === "question";

/** The turn's folder and the home, and whether the agent can leave that folder for another one. */
type TurnPlaces = Required<Places> & { readonly moves?: boolean };

// A part this does not know could change what a yes does, so the card shows the whole input then.
const readCommand = Schema.decodeUnknownOption(
  Schema.Struct({
    command: Schema.String,
    description: Schema.optionalKey(Schema.String),
    timeout: Schema.optionalKey(Schema.Number),
    workdir: Schema.optionalKey(Schema.String),
    cwd: Schema.optionalKey(Schema.String),
    background: Schema.optionalKey(Schema.Literal(false)),
    persistent: Schema.optionalKey(Schema.Literal(false)),
  }),
  { onExcessProperty: "error" },
);
const readFetch = Schema.decodeUnknownOption(Schema.Struct({ url: Schema.String }));

/** What a plugin of the person's says as it asks. */
const wordsIn = ({ content }: acp.ToolCallUpdate) =>
  (content ?? [])
    .flatMap((part) =>
      part.type === "content" && part.content.type === "text" ? [part.content.text] : [],
    )
    .join("\n");

/**
 * The places `call` starts from. OpenCode names the turn's folder for each call, also for one of a
 * helper, which can work elsewhere, or of an agent that moved.
 */
const placesOf = ({ _meta: helper }: acp.ToolCallUpdate, { cwd, home, moves }: TurnPlaces) =>
  helper || moves === true ? { home } : { cwd, home };

function commandAsk(call: acp.ToolCallUpdate, places: TurnPlaces): HarnessAsk | undefined {
  const read = Option.getOrUndefined(readCommand(call.rawInput));
  // OpenCode adds its own folder as `cwd` where the model names none. Any other folder there is the
  // model's, by a name the tool doesn't list, so the card shows the whole input.
  if (read === undefined || read.cwd !== (read.workdir === undefined ? places.cwd : undefined))
    return undefined;
  const at = placesOf(call, places);
  const cwd = read.workdir === undefined ? at.cwd : placeOf(read.workdir, at);
  if (read.workdir !== undefined && cwd === undefined) return undefined;
  const reason = [read.description ?? "", wordsIn(call)].filter((words) => words.trim());
  return {
    kind: "command",
    command: read.command,
    ...(cwd === undefined ? {} : { cwd }),
    access: [],
    ...(reason.length === 0 ? {} : { reason: reason.join("\n") }),
  };
}

function siteAsk({ rawInput }: acp.ToolCallUpdate): HarnessAsk | undefined {
  const read = Option.getOrUndefined(readFetch(rawInput));
  return read && { kind: "command", site: read.url, access: [] };
}

/** Any other tool, with all that it gets. The request names no server for one of the person's. */
function toolAsk(call: acp.ToolCallUpdate): HarnessAsk {
  const gets = call.rawInput ?? call.locations ?? undefined;
  const tool = call.name ?? call.title ?? undefined;
  return {
    kind: "server",
    server: "OpenCode",
    builtIn: true,
    ...(tool === undefined ? {} : { tool }),
    message: wordsIn(call),
    ...(gets === undefined ? {} : { toolGets: JSON.stringify(gets, null, 2) }),
  };
}

function askOf(call: acp.ToolCallUpdate, places: TurnPlaces): HarnessAsk {
  if (call.name === "shell") return commandAsk(call, places) ?? toolAsk(call);
  return (call.name === "webfetch" ? siteAsk(call) : undefined) ?? toolAsk(call);
}

// OpenCode asks for each folder such a call reaches outside its own, and then for the call. Another
// tool can ask for one thing after the other in the same words, so each of its requests has a card.
const WHOLE = new Set(["shell", "read", "glob", "grep", "edit", "write", "patch"]);

/** The card for each call of a turn that starts from `places`. */
export const openCodeCards =
  (places: TurnPlaces): CardOf =>
  (call): AcpCard | string | undefined => {
    const { name } = call;
    if (isUnasked(name ?? "")) return undefined;
    const card = fileCard(call, placesOf(call, places)) ?? { ask: askOf(call, places) };
    return typeof card !== "string" && WHOLE.has(name ?? "") ? { ...card, wholeCall: true } : card;
  };
