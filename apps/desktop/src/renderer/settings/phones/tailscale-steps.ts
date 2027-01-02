// What the guide to Tailscale knows of each step (TailscaleGuide.tsx). It ticks what this computer
// has seen, and it sees no more than its own address and what each phone says or does.
import type { Phone, PhonesView } from "../../../shared/phones.ts";

export const GUIDE_STEPS = ["computer", "home", "phone"] as const;
export type GuideStep = (typeof GUIDE_STEPS)[number];

/** A phone keeps this computer's address on Tailscale, so it can come that way. */
export const keepsAddress = (phones: readonly Phone[]): boolean =>
  phones.some(({ tailscale }) => tailscale === "kept" || tailscale === "came");

export interface GuideNow {
  readonly done: ReadonlySet<GuideStep>;
  /** The step the person is at, or undefined once they are through. */
  readonly current: GuideStep | undefined;
}

/** One phone that came is through, so an unused one holds nothing open. What is off after that
 * takes no step back: `stopsNow` tells it. */
export function guideNow({
  tailscale,
  phones,
}: Pick<PhonesView, "tailscale" | "phones">): GuideNow {
  const came = phones.some((phone) => phone.tailscale === "came");
  const did: Record<GuideStep, boolean> = {
    computer: tailscale || came,
    home: keepsAddress(phones),
    phone: came,
  };
  return {
    done: new Set(GUIDE_STEPS.filter((step) => did[step])),
    current: GUIDE_STEPS.find((step) => !did[step]),
  };
}

type Stops = "accessOff" | "noWay" | "partly" | "tailscaleOff";

/** What keeps the phones from this computer now. "partly" is a port that another program holds on
 * some networks, of which Tailscale can be one. */
export function stopsNow({
  access,
  tailscale,
}: Pick<PhonesView, "access" | "tailscale">): Stops | undefined {
  if (access.state === "off" || access.state === "offNotSaved") return "accessOff";
  if (access.state !== "on") return "noWay";
  if ("taken" in access) return "partly";
  return tailscale ? undefined : "tailscaleOff";
}

/** The names of the phones that still have the step at home before them, by what each needs. */
interface AtHome {
  /** It is connected, and has not said yet that it keeps the address. */
  readonly saving: readonly string[];
  /** It has to connect first. */
  readonly awaited: readonly string[];
  /** It knows this computer at another port, so it can't connect before it is added again. */
  readonly addAgain: readonly string[];
}

const namesOf = (phones: readonly Phone[]): readonly string[] => [
  ...new Set(phones.map(({ name }) => name)),
];

/** The entries that must be added again and were, by their numbers. A phone has a new key each time
 * it is added, so only its name tells: one newer entry of that name settles one old one. */
export function addedAgain(phones: readonly Phone[]): ReadonlySet<string> {
  const settled = new Set<string>();
  const newer = new Map<string, number>();
  // An entry that came later has a higher number.
  for (const { id, name, tailscale } of phones.toSorted((a, b) => Number(b.id) - Number(a.id))) {
    const left = newer.get(name) ?? 0;
    if (tailscale !== "addAgain") newer.set(name, left + 1);
    else if (left > 0) {
      newer.set(name, left - 1);
      settled.add(id);
    }
  }
  return settled;
}

/** An old entry of a phone that was added again since is left out, as nothing waits for it. */
export function atHome(phones: readonly Phone[]): AtHome {
  const notYet = phones.filter(({ tailscale }) => tailscale === "notYet");
  const settled = addedAgain(phones);
  return {
    saving: namesOf(notYet.filter(({ here }) => here)),
    awaited: namesOf(notYet.filter(({ here }) => !here)),
    addAgain: namesOf(
      phones.filter(({ id, tailscale }) => tailscale === "addAgain" && !settled.has(id)),
    ),
  };
}

/** The names of the phones that can come over Tailscale next, while this computer can hear them. */
export const canTry = ({ access, phones }: Pick<PhonesView, "access" | "phones">) =>
  access.state === "on" ? namesOf(phones.filter(({ tailscale }) => tailscale === "kept")) : [];

/** The names of the phones that came over Tailscale. */
export const cameNames = (phones: readonly Phone[]) =>
  namesOf(phones.filter(({ tailscale }) => tailscale === "came"));
