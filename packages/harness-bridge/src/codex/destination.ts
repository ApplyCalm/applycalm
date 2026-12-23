// Where the person's Codex would send a run now, read without starting a thread, so ApplyCalm can
// tell whom a yes covers before any text goes (ARCHITECTURE §3.3, §3.7).
import { Effect } from "effect";
import { CLIENT_INFO, type CodexClient, initialize } from "./client.ts";
import { ConfigAnswer } from "./lockdown.ts";
import { AccountAnswer, ConfigUnread, readProvider } from "./provider.ts";

/** A folder made for this read, and the whole environment Codex gets. */
interface ReadAt {
  readonly cwd: string;
  readonly env: Readonly<Record<string, string>>;
}

/** Makes the handshake and reads where runs go, as the lockdown reads it before each thread. */
export const readDestination = (client: CodexClient, { cwd, env }: ReadAt) =>
  Effect.gen(function* () {
    yield* initialize(client, CLIENT_INFO);
    const asked = { cwd, includeLayers: false };
    const { config } = yield* client.request("config/read", asked, ConfigAnswer);
    const account = yield* client.request("account/read", {}, AccountAnswer);
    return yield* readProvider(config, { account, env });
  }).pipe(
    Effect.catchTag("SchemaError", (error) =>
      Effect.fail(new ConfigUnread({ message: String(error) })),
    ),
  );
