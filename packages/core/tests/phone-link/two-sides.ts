// A phone and a computer that have just met, for the tests of what they then say.
import { nodeCrypto } from "../../src/phone-link/node-crypto.ts";
import { answerHandshake, NOTHING, startHandshake } from "../../src/phone-link/noise.ts";
import { LinkRefused } from "../../src/phone-link/refused.ts";

export const utf8 = (text: string) => new TextEncoder().encode(text);

export const refusedAs = (why: string) => (error: unknown) =>
  error instanceof LinkRefused && error.why === why;

/** The session of each side after a handshake with new keys. */
export async function connected() {
  const computer = nodeCrypto.newKeyPair();
  const prologue = utf8("a test");
  const calling = { own: nodeCrypto.newKeyPair(), theirKey: computer.publicKey, prologue };
  const started = await startHandshake(nodeCrypto, calling, NOTHING);
  const answering = { own: computer, prologue };
  const answered = await answerHandshake(nodeCrypto, answering, started.first, NOTHING);
  const { session } = await started.finish(answered.second);
  return { phone: session, computer: answered.session };
}
