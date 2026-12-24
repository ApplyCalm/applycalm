// Where the phone may look for the computer. This check is the only limit on the connection, as
// React Native's WebSocket goes past iOS's rule against plain connections and Android has none for
// a range. On Android the build also keeps a connection from being sent on (native-code.ts).

/** The private networks the computer listens on, and the phone itself, where a simulator finds it. */
export const PRIVATE_RANGES = [
  "10.0.0.0/8",
  "172.16.0.0/12",
  "192.168.0.0/16",
  "127.0.0.0/8",
] as const;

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

export function isPrivateAddress(address: string): boolean {
  const number = numberOf(address);
  return number !== undefined && PRIVATE_RANGES.some((range) => isIn(range, number));
}
