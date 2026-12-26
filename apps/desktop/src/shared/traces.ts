// The traces ApplyCalm sends to a collector the person named, for developers (ARCHITECTURE §9): the
// address, Settings' Test of it and what the collector answered.
import { Schema } from "effect";

const ADDRESS_MAX = 2000;

/** `typed` as an address traces can go to, or undefined: a whole web address with no sign-in in it. */
export function traceAddress(typed: string): string | undefined {
  const address = typed.trim();
  // `URL` also takes `http:traces.example`, which is not what Settings asks for.
  const whole = address.length <= ADDRESS_MAX && /^https?:\/\/[^/\\]/iu.test(address);
  const url = whole ? URL.parse(address) : null;
  if (url === null) return undefined;
  return url.username === "" && url.password === "" ? address : undefined;
}

/** An address as Settings saves it, without spaces around it. */
const Address = Schema.String.check(
  Schema.makeFilter((address) => traceAddress(address) === address),
);
/** Where the traces go. Empty, as from the start, ApplyCalm keeps and sends none. */
export const TraceSetting = Schema.Union([Schema.Literal(""), Address]);

/** What an address answered to an empty trace. A redirect counts as a refusal and is not followed. */
export const CollectorAnswer = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("connected"), ms: Schema.Int }),
  Schema.Struct({ kind: Schema.Literal("rejected"), status: Schema.Int }),
  Schema.Struct({ kind: Schema.Literal("webPage") }),
  Schema.Struct({ kind: Schema.Literal("timedOut") }),
  Schema.Struct({ kind: Schema.Literal("unreachable") }),
]);
export type CollectorAnswer = typeof CollectorAnswer.Type;
export const parseCollectorAnswer = Schema.decodeUnknownSync(CollectorAnswer);
export { Address as CollectorAddress };

/** The IPC channel of Test. bridge.ts holds the others. */
export const TEST_COLLECTOR = "settings:test-collector";

export interface TracesBridge {
  /** Sends an empty trace to `address`, and answers what came back. It saves nothing. */
  readonly testCollector: (address: string) => Promise<CollectorAnswer>;
}
