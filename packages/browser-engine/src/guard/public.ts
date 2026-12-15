// Layer 1 of the action guard keeps the agent on the public web (ARCHITECTURE §4.4): it opens and
// reads no page of this computer or of the person's own network, whatever link a page shows it.
import { BlockList, isIP } from "node:net";
import { networkInterfaces } from "node:os";

// Each block of IANA's IPv4 special-purpose registry that is not globally reachable, and multicast.
// The anycast addresses reachable inside 192.0.0.0/24 hold no web page.
const SPECIAL_V4 = [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
] as const;

// Of IPv6, only global unicast is public, less the blocks of IANA's IPv6 special-purpose registry
// inside it that are not globally reachable or that carry an IPv4 address of their own.
const GLOBAL_V6 = [["2000::", 3]] as const;
const SPECIAL_V6 = [
  ["2001::", 23],
  ["2001:db8::", 32],
  ["2002::", 16],
  ["3fff::", 20],
] as const;
// A network of IPv6 alone reaches an IPv4 site at its NAT64 address, which ends in the IPv4 address.
const NAT64 = [["64:ff9b::", 96]] as const;

function blocksOf(list: readonly (readonly [string, number])[], type: "ipv4" | "ipv6"): BlockList {
  const blocks = new BlockList();
  for (const [network, prefix] of list) blocks.addSubnet(network, prefix, type);
  return blocks;
}

const special4 = blocksOf(SPECIAL_V4, "ipv4");
const global6 = blocksOf(GLOBAL_V6, "ipv6");
const special6 = blocksOf(SPECIAL_V6, "ipv6");
const nat64 = blocksOf(NAT64, "ipv6");
const specialNat64 = blocksOf(
  SPECIAL_V4.map(([network, prefix]) => [`64:ff9b::${network}`, 96 + prefix] as const),
  "ipv6",
);

type Interface = NonNullable<ReturnType<typeof networkInterfaces>[string]>[number];

// A network wider than a /8, as a tunnel that names every address its own, is no network of this
// computer's alone, so only the interface's address counts.
const WIDEST = 8;

/** Adds the address of `info` and its network to `networks`, an IPv4 one by its NAT64 form too. */
function addNetwork(networks: BlockList, info: Interface): void {
  const prefix = Number(info.cidr?.split("/")[1] ?? 0);
  const forms: [string, number, "ipv4" | "ipv6"][] =
    info.family === "IPv4"
      ? [
          [info.address, prefix, "ipv4"],
          [`64:ff9b::${info.address}`, 96 + prefix, "ipv6"],
        ]
      : [[info.address, prefix, "ipv6"]];
  for (const [address, bits, type] of forms) {
    networks.addAddress(address, type);
    if (prefix >= WIDEST) networks.addSubnet(address, bits, type);
  }
}

/** Whether `ip` is in the network of one of `interfaces`, as `os.networkInterfaces()` gives them. */
export function inNetworkOf(ip: string, interfaces: ReturnType<typeof networkInterfaces>): boolean {
  const kind = isIP(ip) === 4 ? "ipv4" : "ipv6";
  const networks = new BlockList();
  for (const info of Object.values(interfaces).flat())
    if (info !== undefined && isIP(info.address) !== 0) addNetwork(networks, info);
  return networks.check(ip, kind);
}

/** Whether `ip`, an IPv4 or IPv6 address, is on the public internet by IANA's registries. */
function registeredPublic(ip: string): boolean {
  const kind = isIP(ip);
  if (kind === 4) return !special4.check(ip, "ipv4");
  if (kind !== 6) return false;
  if (nat64.check(ip, "ipv6")) return !specialNat64.check(ip, "ipv6");
  return global6.check(ip, "ipv6") && !special6.check(ip, "ipv6");
}

/**
 * Whether `ip`, an IPv4 or IPv6 address, is on the public internet and outside every network of
 * this computer's own, as they are now. A name is not an address.
 */
export function publicIp(ip: string): boolean {
  return registeredPublic(ip) && !inNetworkOf(ip, networkInterfaces());
}

// The sites of this computer that a test build's own servers answer at, each a scheme, a host and
// a port. A person's build allows none.
let localSites: ReadonlySet<string> = new Set();

/** Lets the agent open and read the pages of `origins`, the servers of a test build alone. */
export function allowLocalSites(origins: readonly string[]): void {
  localSites = new Set(origins);
}

/**
 * Whether the page at `address` is on the public web as it is written, or else the host whose
 * addresses decide it. A page from no host, as about:blank or a frame written by its page, is.
 */
export type Judged = { readonly public: boolean } | { readonly host: string };

// Documents that come from no host: a blank or written one, and Chromium's page for a load that
// failed, which names where it failed. Of the rest, only http and https are the public web's.
const HOSTLESS = new Set(["about:", "data:"]);
export const FAILED_PAGE = "chrome-error://chromewebdata/";

const web = (url: URL) => url.protocol === "http:" || url.protocol === "https:";

export function judgeAddress(address: string): Judged {
  // A frame that holds no document yet has no address, and nothing in it came from a host.
  if (address === "" || address === FAILED_PAGE) return { public: true };
  const parsed = URL.parse(address);
  if (parsed === null) return { public: false };
  if (HOSTLESS.has(parsed.protocol)) return { public: true };
  // A blob holds what a page made, so it is judged by that page's address alone. A page with no
  // origin of its own, such as a sandboxed frame or a file's page, names its blobs "null", wherever
  // it came from, and the tab opens a blob in no frame.
  if (parsed.protocol === "blob:" && parsed.pathname.startsWith("null/")) return { public: true };
  const url = parsed.protocol === "blob:" ? URL.parse(parsed.pathname) : parsed;
  if (url === null || !web(url)) return { public: false };
  if (localSites.has(url.origin)) return { public: true };
  const host = url.hostname.replace(/^\[(.*)\]$/, "$1");
  return isIP(host) === 0 ? { host } : { public: publicIp(host) };
}

/** Every address `host` reaches, as the browser's own resolver gives them. */
export type Resolve = (host: string) => Promise<readonly string[]>;

/** Whether a host that reaches `addresses` is on the public web: it reaches some, and all are. */
export const allPublic = (addresses: readonly string[]): boolean =>
  addresses.length > 0 && addresses.every(publicIp);

/** Whether the agent may open or read the page at `address`: only one on the public web. */
export async function onPublicWeb(address: string, resolve: Resolve): Promise<boolean> {
  const judged = judgeAddress(address);
  if ("public" in judged) return judged.public;
  return allPublic(await resolve(judged.host));
}

/** Chromium's name for why a lookup failed, as ERR_NAME_NOT_RESOLVED, or nothing for another error. */
export function lookupFailure(cause: unknown): string | undefined {
  return cause instanceof Error ? /\bnet::(ERR_[A-Z_]+)\b/.exec(cause.message)?.[1] : undefined;
}
