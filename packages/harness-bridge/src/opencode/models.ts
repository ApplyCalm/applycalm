import { Schema } from "effect";
import { isSameName } from "../typed.ts";

export type ModelSource = "free" | "direct";

// With no Console credentials, OpenCode filters out every model with a positive input price.
// OpenCode’s zero-retention and no-training terms cover these three. See ARCHITECTURE §3.5.
const free = new Set([
  "opencode/deepseek-v4.1-flash-free",
  "opencode/hy4-flash-free",
  "opencode/mimo-v2.6-flash-free",
]);
const direct = new Set(["openai", "anthropic", "mistral"]);
const Connections = Schema.Array(
  Schema.Struct({
    id: Schema.String,
    connections: Schema.Array(
      Schema.Struct({
        type: Schema.String,
        method: Schema.optionalKey(Schema.String),
        name: Schema.optionalKey(Schema.String),
        status: Schema.optionalKey(Schema.Unknown),
      }),
    ),
  }),
);
const read = Schema.decodeUnknownSync(Schema.fromJsonString(Connections));

export function keylessSearch(json: string) {
  return !read(json).some((item) => item.id === "tinyfish" && item.connections.length > 0);
}

/** The providers with one stored key, or with a key in a variable the person `typed` in Settings. */
export function directProviders(
  json: string,
  typed: readonly string[] = [],
  platform: NodeJS.Platform = process.platform,
): string[] {
  const inventory = read(json);
  const isTyped = ({ type, name }: { readonly type: string; readonly name?: string }) =>
    type === "env" && name !== undefined && typed.some((one) => isSameName(one, name, platform));
  return inventory
    .filter(
      ({ id, connections }) =>
        direct.has(id) &&
        inventory.filter((item) => item.id === id).length === 1 &&
        (connections.some(isTyped) ||
          (connections.length === 1 &&
            connections.every(
              (c) => c.type === "credential" && c.method === "key" && c.status === undefined,
            ))),
    )
    .map((c) => c.id);
}

export function eligibleModels(
  source: ModelSource,
  models: readonly string[],
  connected: readonly string[],
) {
  return models.filter((model) => {
    if (source === "free") return free.has(model);
    const provider = model.split("/")[0];
    return (
      provider !== undefined &&
      direct.has(provider) &&
      connected.includes(provider) &&
      /^[a-z0-9-]+\/[a-zA-Z0-9][a-zA-Z0-9._-]{0,160}$/u.test(model)
    );
  });
}
