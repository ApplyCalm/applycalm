// The addresses other devices of the same home or office reach this computer at. The interfaces
// left out follow T3 Code's (startupAccess.ts and DesktopServerExposure.ts).
import { BlockList, isIPv4 } from "node:net";
import { type NetworkInterfaceInfo, networkInterfaces } from "node:os";

/** The most a phone takes, by the schema of its place (messages.ts). */
const MOST = 16;

const PRIVATE = new BlockList();
PRIVATE.addSubnet("10.0.0.0", 8);
PRIVATE.addSubnet("172.16.0.0", 12);
PRIVATE.addSubnet("192.168.0.0", 16);

/** Whether `address` is of a private network, which no caller on the internet can hold. */
export const isPrivateAddress = (address: string): boolean =>
  isIPv4(address) && PRIVATE.check(address);

/**
 * Whether a caller at `from` is on a private network, the one of `address` or one linked to it, or
 * is this computer. A router can pass a call from outside on to a private address, and the caller
 * then shows where it is from.
 */
export const isNearby = (from: string | undefined, address: string): boolean =>
  from !== undefined && (from === address || isPrivateAddress(from));

// A computer's own containers and virtual machines, where no phone is, and the tunnels of a VPN,
// whose far end can be a whole company. A tunnel can have any name, but no hardware address.
const VIRTUAL =
  /^(docker|br-[0-9a-f]{12}$|veth|virbr|vmnet|vboxnet|podman|cni|flannel|cali|tunl|kube-ipvs|lxcbr|lxdbr|bridge[1-9]\d\d|utun|ipsec|ppp|tun|tap|wg)|^vEthernet \((Default Switch|WSL.*)\)$|\* \d+$/;
const VIRTUAL_HARDWARE = /^(0a:00:27|00:50:56:c0:00|00:00:00:00:00):/i;

type Interfaces = Readonly<Record<string, readonly NetworkInterfaceInfo[] | undefined>>;

export function phoneAddresses(interfaces: Interfaces = networkInterfaces()): string[] {
  const found = Object.entries(interfaces).flatMap(([name, addresses = []]) =>
    VIRTUAL.test(name)
      ? []
      : addresses.filter(
          ({ address, internal, mac }) =>
            !internal && !VIRTUAL_HARDWARE.test(mac) && isPrivateAddress(address),
        ),
  );
  return [...new Set(found.map(({ address }) => address))].toSorted().slice(0, MOST);
}
