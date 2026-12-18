import { serveTools } from "@applycalm/harness-bridge/tools/server";
import { Effect, Layer } from "effect";

export async function failingServer() {
  const tools = await serveTools(
    Layer.effectDiscard(Effect.addFinalizer(() => Effect.die(new Error("Failed to close tools")))),
  );
  // The first request installs the finalizer even if the harness never starts.
  const reply = await fetch(tools.url, {
    method: "POST",
    headers: { authorization: tools.authorization },
  });
  await reply.arrayBuffer();
  return tools;
}
