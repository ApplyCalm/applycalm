// The app server's messages: JSON-RPC 2.0 without its version field, one message a line, as
// Codex's own schema and T3 Code's client (effect-codex-app-server) frame them.
import { Schema } from "effect";

export const RequestId = Schema.Union([Schema.Int, Schema.String]);

const RpcError = Schema.Struct({
  code: Schema.Int,
  message: Schema.String,
  data: Schema.optionalKey(Schema.Unknown),
});

/** A request Codex makes of the client, such as an approval. */
const CodexRequest = Schema.Struct({
  id: RequestId,
  method: Schema.String,
  params: Schema.optionalKey(Schema.Unknown),
});

const Notification = Schema.Struct({
  method: Schema.String,
  params: Schema.optionalKey(Schema.Unknown),
});

const Refusal = Schema.Struct({ id: RequestId, error: RpcError });
const Answer = Schema.Struct({ id: RequestId, result: Schema.Unknown });

/** Codex's reply to a request the client sent: its result, or its error. */
export type Reply = typeof Refusal.Type | typeof Answer.Type;

// A struct keeps keys it does not name out of its result, so the members go most keys first.
export const Incoming = Schema.Union([CodexRequest, Refusal, Answer, Notification]);
export type Incoming = typeof Incoming.Type;

/** One line of Codex's output, or a failure that says why it is not a message. */
export const readMessage = Schema.decodeUnknownEffect(Schema.fromJsonString(Incoming));
