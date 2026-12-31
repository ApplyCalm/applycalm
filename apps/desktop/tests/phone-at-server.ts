// What a scripted phone does to reach its computer through ApplyCalm's own server (meeting-place.ts).
import assert from "node:assert/strict";
import type { KeyPair } from "@applycalm/core/phone-link/crypto";
import type { Invite } from "@applycalm/core/phone-link/invite";
import type { FromComputer } from "@applycalm/core/phone-link/messages";
import { MEET_PATHS } from "@applycalm/server-contract/meeting";
import { WebSocket } from "@effect/platform-node/NodeWS";
import { Redacted } from "effect";
import type { MeetingPlace } from "./meeting-place.ts";
import { hearsPast, type KnownPhone, phoneOver } from "./scripted-phone.ts";

type Allowed = Extract<FromComputer, { readonly state: "allowed" }>;

/** What a phone hears next of whether it is allowed, past the lists. */
export async function welcomed(phone: KnownPhone): Promise<Allowed> {
  const heard = await hearsPast("list", phone);
  assert.ok(heard.type === "pair" && heard.state === "allowed", JSON.stringify(heard));
  return heard;
}

/** The phone keeps the key it was offered, and hears that the computer waits with it. */
export async function keeps(phone: KnownPhone, key: Allowed["meet"]): Promise<string> {
  assert.ok(key !== undefined && key !== null, "The phone was offered no key");
  await phone.send({ type: "meetKept", key });
  const back = await hearsPast("list", phone);
  assert.ok(back.type === "meetKept", JSON.stringify(back));
  assert.equal(Redacted.value(back.key), Redacted.value(key));
  return Redacted.value(key);
}

/** Calls the computer of `invite` from elsewhere. */
export function callsFrom(place: MeetingPlace, { key, own, invite }: Away): KnownPhone {
  const socket = new WebSocket(`${place.address.replace("http", "ws")}${MEET_PATHS.phone}`, {
    headers: { authorization: `Bearer ${key}` },
  });
  return phoneOver(socket, { own, theirKey: invite.key });
}

interface Away {
  readonly key: string;
  readonly own: KeyPair;
  readonly invite: Invite;
}

export const endsFor = async (phone: KnownPhone) => {
  assert.deepEqual(await hearsPast("list", phone), { type: "closed" });
};
