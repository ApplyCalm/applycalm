// A phone and a computer joined by a wire the test holds, so it decides what arrives.
import { ComputerEnd, type LinkEvents, PhoneEnd, type Wire } from "../../src/phone-link/link.ts";
import type { KeyPair, LinkCrypto } from "../../src/phone-link/crypto.ts";
import type { FromComputer, FromPhone } from "../../src/phone-link/messages.ts";
import { nodeCrypto } from "../../src/phone-link/node-crypto.ts";

export const PLACE = { hosts: ["192.168.1.20"], port: 47_321 };

/** What one side heard, and the frames it sent that the test has not delivered. */
export interface Side<In> {
  readonly opened: Uint8Array[];
  readonly heard: In[];
  readonly ended: string[];
  readonly sent: Uint8Array[];
  closed: number;
}

export function side<In>(): Side<In> & { readonly wire: Wire; readonly events: LinkEvents<In> } {
  const one: Side<In> = { opened: [], heard: [], ended: [], sent: [], closed: 0 };
  return Object.assign(one, {
    wire: {
      send: (frame: Uint8Array) => void one.sent.push(frame),
      close: () => void (one.closed += 1),
    },
    events: {
      opened: (key: Uint8Array) => void one.opened.push(key),
      message: (message: In) => void one.heard.push(message),
      ended: (why: string) => void one.ended.push(why),
    },
  });
}

interface Joining {
  readonly phoneCrypto?: LinkCrypto;
  readonly computer?: KeyPair;
  /** The key in the QR code the phone scanned, when it is not the computer's. */
  readonly scanned?: Uint8Array;
}

/** Both ends, before a single message. `settle` delivers until neither side has more to send. */
export function join({
  phoneCrypto = nodeCrypto,
  computer: own = nodeCrypto.newKeyPair(),
  scanned = own.publicKey,
}: Joining = {}) {
  const phoneKeys = nodeCrypto.newKeyPair();
  const atPhone = side<FromComputer>();
  const atComputer = side<FromPhone>();
  const phone = new PhoneEnd(
    phoneCrypto,
    { own: phoneKeys, theirKey: scanned },
    atPhone.wire,
    atPhone.events,
  );
  const computer = new ComputerEnd(nodeCrypto, own, atComputer.wire, atComputer.events);
  const settle = async () => {
    while (atPhone.sent.length + atComputer.sent.length > 0) {
      for (const frame of atPhone.sent.splice(0)) await computer.receive(frame);
      for (const frame of atComputer.sent.splice(0)) await phone.receive(frame);
    }
  };
  return { phone, computer, atPhone, atComputer, phoneKeys, own, settle };
}

/** Both ends after their hellos, and, unless told otherwise, after the person pressed Allow. */
export async function opened(allowed = true, joining: Joining = {}) {
  const both = join(joining);
  await both.phone.start();
  await both.settle();
  if (allowed) await both.computer.allow(PLACE);
  await both.settle();
  return both;
}
