// The ways from the phone to its computer: the computer's own addresses, at home or over Tailscale,
// and ApplyCalm's own server for a phone on another network (docs/ARCHITECTURE.md §8).
import type { Place } from "@applycalm/core/phone-link/messages";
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

/** Opens a socket at the server, where the computer waits with its part of `key`. */
export type Meets = (key: MeetKey) => WebSocket;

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
  readonly open: () => WebSocket;
  /** How long it has to answer. */
  readonly answerMs: number;
  /** How long it may be silent once it is open. */
  readonly quietMs: number;
}

/** Where the computer answers at `host`. An IPv6 address needs brackets before a port. */
export const urlOf = (host: string, port: number): string =>
  `ws://${host.includes(":") ? `[${host}]` : host}:${port}`;

/** The addresses to try before the server, each with its time. */
function near(hosts: readonly string[], wasThere: boolean): readonly (readonly [string, number])[] {
  if (wasThere) {
    // The person can be back home. Every address is tried again once the server fails.
    const home = hosts.find((host) => !isTailscaleAddress(host)) ?? hosts[0];
    return home === undefined ? [] : [[home, NEAR_MS]];
  }
  let left = ALL_NEAR_MS;
  return hosts.flatMap((host) => {
    const ms = Math.min(left, isTailscaleAddress(host) ? TAILSCALE_MS : NEAR_MS);
    left -= ms;
    return ms === 0 ? [] : [[host, ms] as const];
  });
}

/** The ways to `computer` in the order to try them. `meets` is there in a build that knows the
 * server, and the phone calls no address outside private networks but the server's. */
export function waysTo(computer: Computer, meets: Meets | undefined): readonly Way[] {
  const { port, meet = [], home, wasThere = false } = computer;
  const hosts = computer.hosts.filter(isPrivateAddress);
  const toAddress = ([host, answerMs]: readonly [string, number]): Way => ({
    host,
    open: () => new WebSocket(urlOf(host, port)),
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
  const addresses =
    there.length === 0 ? hosts.map((host) => [host, ANSWER_MS] as const) : near(hosts, wasThere);
  // The computer can be back where it was, and nothing said so if the server fails or is off now.
  const isLast = home !== undefined && !hosts.includes(home) && isPrivateAddress(home);
  return [...addresses.map(toAddress), ...there, ...(isLast ? [toAddress([home, ANSWER_MS])] : [])];
}
