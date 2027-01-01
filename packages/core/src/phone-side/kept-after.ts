// What the phone keeps of its computer once the computer said something new of itself.
import { type Computer, MOST_HOSTS } from "../phone-link/messages.ts";
import type { MeetKey } from "@applycalm/server-contract/meeting";
import { Redacted } from "effect";
import type { Kept } from "./kept.ts";
import { isTailscaleAddress } from "./private-addresses.ts";

/** How many keys for the server the phone keeps. A computer that offers one after another and never
 * says that it waits with one is no computer of this app. */
const MOST_KEYS = 4;

const same = (one: MeetKey) => (other: MeetKey) => Redacted.value(one) === Redacted.value(other);

/**
 * Tailscale can be off there for a while, as when it updates itself, and the phone must still find
 * the computer over it later. A computer that is on no network now says no address at all. Where
 * the list is full, the address `at`, which it has just answered at, goes first and stays.
 */
function placeAfter(
  before: Kept,
  { hosts, port }: Computer,
  at: string | undefined,
): Pick<Kept, "hosts" | "port"> {
  if (hosts.length === 0) return { hosts: before.hosts, port: before.port };
  if (hosts.some(isTailscaleAddress)) return { hosts, port };
  const free = Math.max(MOST_HOSTS / 2, MOST_HOSTS - hosts.length);
  const away = before.hosts.filter(isTailscaleAddress).slice(0, free);
  const room = MOST_HOSTS - away.length;
  const first = hosts.length > room ? hosts.filter((host) => host === at) : [];
  const near = [...first, ...hosts.filter((host) => !first.includes(host))].slice(0, room);
  return { hosts: [...near, ...away], port };
}

/** Where the phone last had the computer on one network with it. It has it at `at` now, or through
 * the server where that is undefined. */
function homeAfter(before: Kept, at: string | undefined): string | undefined {
  if (at !== undefined && !isTailscaleAddress(at)) return at;
  return before.home ?? before.hosts.find((host) => !isTailscaleAddress(host));
}

function keysAfter(before: readonly MeetKey[], said: Computer["meet"]): readonly MeetKey[] {
  if (said === undefined) return before;
  if (said === null) return [];
  const isSaid = same(said);
  const keys = [said, ...before.filter((key) => !isSaid(key))];
  if (keys.length <= MOST_KEYS) return keys;
  // The computer took the oldest, and waits with it as long as its word of a later one gets lost.
  return [...keys.slice(0, MOST_KEYS - 1), ...keys.slice(-1)];
}

/** What the phone keeps of a computer that it has at the address `at`, or through the server where
 * there is none, and that `said` where it is. */
export function keptAfter(before: Kept, said: Computer, at?: string): Kept {
  const { meet: keys = [], name: named, ...rest } = before;
  const [name, meet] = [said.name ?? named, keysAfter(keys, said.meet)];
  const home = homeAfter(before, at);
  return {
    ...rest,
    ...placeAfter(before, said, at),
    ...(home === undefined ? {} : { home }),
    ...(name === undefined ? {} : { name }),
    ...(meet.length === 0 ? {} : { meet }),
  };
}

/** The same once the computer waits with `key`, which makes every older one worth nothing. */
export function keptWaiting(before: Kept, key: MeetKey): Kept {
  const at = before.meet?.findIndex(same(key)) ?? -1;
  return at === -1 ? before : { ...before, meet: before.meet?.slice(0, at + 1) ?? [] };
}

/** The same where the safe refused `after`. A key that it does not hold is gone once the app closes,
 * so the phone does not count on it. What the computer took back is gone either way. */
export function keptRefused(before: Kept, after: Kept): Kept {
  const { meet: keys = [], ...rest } = after;
  const meet = keys.filter((key) => before.meet?.some(same(key)));
  return { ...rest, ...(meet.length === 0 ? {} : { meet }) };
}

const written = ({ hosts, port, home, name, meet = [] }: Kept) =>
  JSON.stringify([hosts, port, home, name, meet.map(Redacted.value)]);
export const sameKept = (one: Kept, other: Kept): boolean => written(one) === written(other);
/** Where the computer said it is, to tell whether it says another place. */
export const placeIn = (kept: Kept | undefined): string =>
  JSON.stringify([kept?.hosts, kept?.port]);
