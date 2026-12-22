// A Codex that answers what comes before a thread, and `thread/start`, for a person's `config`.
import { Effect, PubSub, Schema } from "effect";
import type { CodexClient, CodexEvent } from "../../src/codex/client.ts";

export interface Asked {
  readonly method: string;
  readonly params: unknown;
}

/** A Codex signed in with an OpenAI API key, unless `account` says otherwise. */
export function stubClient(
  config: Readonly<Record<string, unknown>>,
  calls: Asked[],
  account: unknown = { account: { type: "apiKey" }, requiresOpenaiAuth: true },
) {
  const events = Effect.runSync(PubSub.unbounded<CodexEvent>());
  const client: CodexClient = {
    request: (method, params, schema) => {
      calls.push({ method, params });
      if (method === "initialize") {
        return Schema.decodeUnknownEffect(schema)({
          codexHome: "/tmp/codex",
          platformFamily: "unix",
          platformOs: "macos",
          userAgent: "codex/0.173.0",
        });
      }
      if (method === "config/read") return Schema.decodeUnknownEffect(schema)({ config });
      if (method === "account/read") return Schema.decodeUnknownEffect(schema)(account);
      if (method === "skills/list") return Schema.decodeUnknownEffect(schema)({ data: [] });
      if (method === "thread/start")
        return Schema.decodeUnknownEffect(schema)({ thread: { id: "own-thread-1" } });
      return Effect.die(new Error(`Unexpected method ${method}`));
    },
    notify: () => Effect.void,
    stopped: Effect.never,
    subscribe: PubSub.subscribe(events),
  };
  return client;
}
