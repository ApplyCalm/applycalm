// The stand-in of ApplyCalm's own server between the phone and the computer of phone-here.ts.
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { type MeetKey, phonesKey } from "@applycalm/server-contract/meeting";
import { Redacted } from "effect";
import { type MeetingPlace, meetingPlace } from "../../../../apps/desktop/tests/meeting-place.ts";
import type { Stays } from "../../src/phone-side/pace.ts";
import { type Meets, socketAt } from "../../src/phone-side/ways.ts";
import { type Here, here } from "./phone-here.ts";
import { type Guest, until } from "./test-computer.ts";

const sha256 = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest();
/** A key as the computer makes it, and what its phone gets of it. */
export function newKey() {
  const computer: MeetKey = Redacted.make(randomBytes(32).toString("base64url"));
  return { computer, phone: phonesKey(computer, sha256) };
}

export const meetsAt =
  (address: string): Meets =>
  (key) => {
    const { url, headers } = socketAt({ address, version: "1.2.3" }, key);
    // The types are React Native's, which takes the headers in another place than Bun and Node.
    const socket: unknown = Reflect.construct(WebSocket, [url, { headers }]);
    assert(socket instanceof WebSocket);
    return socket;
  };

export const withServer =
  (body: (at: Here, place: MeetingPlace) => Promise<void>, stays?: Stays) => async () => {
    const place = await meetingPlace();
    try {
      await here((at) => body(at, place), meetsAt(place.address), stays);
    } finally {
      await place.close();
    }
  };

/** The keys that the phone said it keeps, in order. */
export const saidKept = ({ heard }: Guest) =>
  heard.flatMap((message) => (message.type === "meetKept" ? [Redacted.value(message.key)] : []));
export const saysKept = (guest: Guest, key: MeetKey) =>
  until(() => saidKept(guest).at(-1) === Redacted.value(key));

export const throughServer = ({ link }: Here) => {
  const view = link.view();
  return view.state === "paired" && view.throughServer === true;
};
