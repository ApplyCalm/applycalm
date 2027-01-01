// Where the phone may look for the computer. This check is the only limit on the connection, as
// React Native's WebSocket goes past iOS's rule against plain connections and Android has none for
// a range. On Android the build also keeps a connection from being sent on (native-code.ts).

/** Tailscale gives out IPv4 addresses in this range, which mobile networks use too. */
const TAILSCALE_4 = "100.64.0.0/10";

/** The private networks the computer listens on, the phone itself, where a simulator finds it, and
 * the two ranges of Tailscale. No address on the internet is in any of them. */
export const PRIVATE_RANGES = [
  "10.0.0.0/8",
  "172.16.0.0/12",
  "192.168.0.0/16",
  "127.0.0.0/8",
  TAILSCALE_4,
  "fd7a:115c:a1e0::/48",
] as const;

/** The first three groups of each IPv6 address Tailscale gives out. */
const TAILSCALE_6 = "fd7a:115c:a1e0";
const GROUP = /^[\da-f]{1,4}$/i;

// No zero in front, since some programs read such a number in base 8.
const PART = /^(?:0|[1-9]\d{0,2})$/;

/** The four parts of an IPv4 address as one number, or undefined when `address` is none. */
function numberOf(address: string): number | undefined {
  const parts = address.split(".");
  if (parts.length !== 4 || !parts.every((part) => PART.test(part) && Number(part) <= 255))
    return undefined;
  return parts.reduce((sum, part) => sum * 256 + Number(part), 0);
}

function isIn(range: string, address: number): boolean {
  const [start = "", bits] = range.split("/");
  const size = 2 ** (32 - Number(bits));
  return Math.floor(address / size) === Math.floor((numberOf(start) ?? 0) / size);
}

/** Whether `address` is a whole IPv6 address of Tailscale's, whose first groups stand in full. */
function isTailscale6(address: string): boolean {
  const halves = address.split("::").map((half) => (half === "" ? [] : half.split(":")));
  const groups = halves.flat();
  const whole =
    halves.length === 1 ? groups.length === 8 : halves.length === 2 && groups.length < 8;
  const start = halves[0]?.slice(0, 3).join(":").toLowerCase();
  return whole && start === TAILSCALE_6 && groups.every((group) => GROUP.test(group));
}

/** Whether `address` is in Tailscale's ranges, which the computer names for its Tailscale alone. */
export function isTailscaleAddress(address: string): boolean {
  const number = numberOf(address);
  return number === undefined ? isTailscale6(address) : isIn(TAILSCALE_4, number);
}

export function isPrivateAddress(address: string): boolean {
  const number = numberOf(address);
  if (number === undefined) return isTailscale6(address);
  return PRIVATE_RANGES.some((range) => !range.includes(":") && isIn(range, number));
}
