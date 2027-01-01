// The ways from the phone to its computer: the computer's own addresses, at home or over Tailscale,
// and ApplyCalm's own server for a phone on another network (docs/ARCHITECTURE.md §8).
import type { Place } from "../phone-link/messages.ts";
import { VERSION_HEADER } from "@applycalm/server-contract/address";
import { MEET_PATHS, type MeetKey } from "@applycalm/server-contract/meeting";
import { Redacted } from "effect";
import { isPrivateAddress, isTailscaleAddress } from "./private-addresses.ts";

/** How long an address has to answer. The next one is not called sooner, as the computer keeps
 * only the latest call of a phone. */
export const ANSWER_MS = 5000;
/** The same where the phone can also meet the computer at the server, so that a person who is out
 * does not wait long for addresses at home. Tailscale may have to find its own way first. */
export const NEAR_MS = 2000;
export const TAILSCALE_MS = 4000;
/** What all addresses have together then. */
export const ALL_NEAR_MS = 8000;
/** The server holds the phone for some seconds, as its computer can be between two sockets. */
export const SERVER_MS = 10_000;

/** How long an open connection may be silent. The computer says its list, or the digits, again every
 * ten seconds, and a computer that went to sleep closes nothing. */
export const QUIET_MS = 35_000;
/** Through the server it says something every five seconds. */
export const SERVER_QUIET_MS = 20_000;

/** What a call needs of a socket, which the one of Node's `ws` has too. */
export interface CallSocket {
  binaryType: string;
  send(frame: Uint8Array<ArrayBuffer>): void;
  close(): void;
  addEventListener(type: "open", hears: () => void): void;
  addEventListener(type: "message", hears: (event: { readonly data?: unknown }) => void): void;
  addEventListener(
    type: "close",
    hears: (event: { readonly code?: number | undefined }) => void,
  ): void;
}

/** Opens a socket at an address of the computer's own. */
export type Dials = (url: string) => CallSocket;

/** Opens a socket at the server, where the computer waits with its part of `key`. */
export type Meets = (key: MeetKey) => CallSocket;

export interface AtServer {
  readonly address: string;
  /** The version of this app. */
  readonly version: string;
}

/** With what a phone opens its socket at the server. */
export const socketAt = ({ address, version }: AtServer, key: MeetKey) => ({
  url: `${address.replace(/^http/u, "ws")}${MEET_PATHS.phone}`,
  headers: { authorization: `Bearer ${Redacted.value(key)}`, [VERSION_HEADER]: version },
});

/** Where a computer is and the key it must hold. */
export interface Computer extends Place {
  readonly key: Uint8Array;
  /** Where the phone last had it on one network with it. */
  readonly home?: string;
  /** The keys by which the phone can meet it at the server, the latest first. */
  readonly meet?: readonly MeetKey[];
  /** Whether the phone last had it there. */
  readonly wasThere?: boolean;
}

export interface Way {
  /** The computer's own address, or undefined for the server. */
  readonly host: string | undefined;
  readonly open: () => CallSocket;
  /** How long it has to answer. */
  readonly answerMs: number;
  /** How long it may be silent once it is open. */
  readonly quietMs: number;
}

/** Where the computer answers at `host`. An IPv6 address needs brackets before a port. */
export const urlOf = (host: string, port: number): string =>
  `ws://${host.includes(":") ? `[${host}]` : host}:${port}`;

/** An address and how long it has to answer. */
type Try = readonly [host: string, ms: number];

const timeOf = (host: string) => (isTailscaleAddress(host) ? TAILSCALE_MS : NEAR_MS);

/** The addresses to try before the server, each with its time. */
function near(hosts: readonly string[], { home, wasThere = false }: Computer): readonly Try[] {
  if (wasThere) {
    // The person can be back home, or have turned Tailscale on again.
    const own = hosts.filter((host) => !isTailscaleAddress(host));
    const first = own.find((host) => host === home) ?? own[0];
    const both = [first, hosts.find(isTailscaleAddress)];
    return both.flatMap((host) => (host === undefined ? [] : [[host, NEAR_MS] as const]));
  }
  let left = ALL_NEAR_MS;
  return hosts.flatMap((host) => {
    const ms = Math.min(left, timeOf(host));
    left -= ms;
    return ms === 0 ? [] : [[host, ms] as const];
  });
}

/** `computer` with the address that answered `last` before its others. */
export function lastFirst(computer: Computer, last = computer.home): Computer {
  const { hosts } = computer;
  if (last === undefined || !hosts.includes(last)) return computer;
  return { ...computer, hosts: [last, ...hosts.filter((host) => host !== last)] };
}

/** The ways to `computer` in the order to try them. `meets` is there in a build that knows the
 * server, and the phone calls no address outside private networks but the server's. */
export function waysTo(
  computer: Computer,
  meets: Meets | undefined,
  dials: Dials = (url) => new WebSocket(url),
): readonly Way[] {
  const { port, meet = [], home } = computer;
  const hosts = computer.hosts.filter(isPrivateAddress);
  const toAddress = ([host, answerMs]: Try): Way => ({
    host,
    open: () => dials(urlOf(host, port)),
    answerMs,
    quietMs: QUIET_MS,
  });
  const there =
    meets === undefined
      ? []
      : meet.map((key) => ({
          host: undefined,
          open: () => meets(key),
          answerMs: SERVER_MS,
          quietMs: SERVER_QUIET_MS,
        }));
  // The computer can be back where it was, and nothing said so if the server fails or is off now.
  const isGone = home !== undefined && !hosts.includes(home) && isPrivateAddress(home);
  const back = isGone ? [home] : [];
  const whole = (host: string) => toAddress([host, ANSWER_MS]);
  if (there.length === 0) return [...hosts, ...back].map(whole);
  // A slow phone or computer at home can need more than the short time before the server.
  return [...near(hosts, computer).map(toAddress), ...there, ...[...back, ...hosts].map(whole)];
}
