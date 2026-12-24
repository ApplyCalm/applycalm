// The addresses the person's phone reaches this computer at: the private ones of a home or office,
// and Tailscale's when the person runs it. The interfaces left out, and the way Tailscale's is told
// from others, follow T3 Code's (startupAccess.ts, DesktopServerExposure.ts, PrivateNetworkListener.ts).
import { BlockList, isIP, isIPv4 } from "node:net";
import { type NetworkInterfaceInfo, networkInterfaces } from "node:os";

/** The most a phone takes, by the schema of its place (messages.ts). */
const MOST = 16;

const PRIVATE = new BlockList();
PRIVATE.addSubnet("10.0.0.0", 8);
PRIVATE.addSubnet("172.16.0.0", 12);
PRIVATE.addSubnet("192.168.0.0", 16);

// The ranges Tailscale gives out. Other VPNs and mobile networks use the first one too.
const TAILSCALE = new BlockList();
TAILSCALE.addSubnet("100.64.0.0", 10);
TAILSCALE.addSubnet("fd7a:115c:a1e0::", 48, "ipv6");

/** Whether `address` is of a private network, which no caller on the internet can hold. */
export const isPrivateAddress = (address: string): boolean =>
  isIPv4(address) && PRIVATE.check(address);

/** Whether `address` is in Tailscale's ranges. Only its interface says that it is Tailscale's. */
export const isTailscaleAddress = (address: string): boolean => {
  const version = isIP(address);
  return version !== 0 && TAILSCALE.check(address, version === 4 ? "ipv4" : "ipv6");
};

/**
 * Whether a caller at `from` is on the network of `address` or on a private one linked to it, or is
 * this computer. A router can pass a call from outside on to a private address, and the caller then
 * shows where it is from. Tailscale's address is for callers on Tailscale alone.
 */
export const isNearby = (from: string | undefined, address: string): boolean =>
  from !== undefined &&
  (from === address ||
    (isTailscaleAddress(address) ? isTailscaleAddress(from) : isPrivateAddress(from)));

// A computer's own containers and virtual machines, where no phone is, and the tunnels of a VPN,
// whose far end can be a whole company. A tunnel can have any name, but no hardware address.
const VIRTUAL =
  /^(docker|br-[0-9a-f]{12}$|veth|virbr|vmnet|vboxnet|podman|cni|flannel|cali|tunl|kube-ipvs|lxcbr|lxdbr|bridge[1-9]\d\d|utun|ipsec|ppp|tun|tap|wg)|^vEthernet \((Default Switch|WSL.*)\)$|\* \d+$/;
const VIRTUAL_HARDWARE = /^(0a:00:27|00:50:56:c0:00|00:00:00:00:00):/i;

type Interfaces = Readonly<Record<string, readonly NetworkInterfaceInfo[] | undefined>>;

const TAILSCALE_NAME = /^tailscale(?:\d+|ipv[46])?$/i;

/** The addresses Tailscale gave this computer, when these are of its interface. */
function tailscalesOf(name: string, addresses: readonly NetworkInterfaceInfo[]): string[] {
  const found = addresses.flatMap(({ address, internal }) =>
    !internal && isTailscaleAddress(address) ? [address] : [],
  );
  // macOS names it as any other tunnel, and nothing else holds an address of its IPv6 range.
  return TAILSCALE_NAME.test(name) || found.some((address) => !isIPv4(address)) ? found : [];
}

/** Every address a phone can call, the private ones first. */
export function phoneAddresses(interfaces: Interfaces = networkInterfaces()): string[] {
  const all = Object.entries(interfaces);
  const near = all.flatMap(([name, addresses = []]) =>
    VIRTUAL.test(name) || TAILSCALE_NAME.test(name)
      ? []
      : addresses.filter(
          ({ address, internal, mac }) =>
            !internal && !VIRTUAL_HARDWARE.test(mac) && isPrivateAddress(address),
        ),
  );
  const tailscale = all.flatMap(([name, addresses = []]) => tailscalesOf(name, addresses));
  const away = [...new Set(tailscale)].toSorted().slice(0, MOST);
  const home = [...new Set(near.map(({ address }) => address))].toSorted();
  return [...home.slice(0, MOST - away.length), ...away];
}
