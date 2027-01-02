// What the guide to Tailscale knows of each step (TailscaleGuide.tsx). It ticks what this computer
// has seen, and it sees no more than its own address and what each phone says or does.
import type { Phone, PhonesView } from "../../../shared/phones.ts";

export const GUIDE_STEPS = ["computer", "home", "phone"] as const;
export type GuideStep = (typeof GUIDE_STEPS)[number];

/** A phone keeps this computer's address on Tailscale, so it can come that way. */
export const keepsAddress = (phones: readonly Phone[]): boolean =>
  phones.some(({ tailscale }) => tailscale !== "notYet");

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

/** The names of the phones that can do `step` now, each of which is enough. */
export const waitsFor = (
  step: Exclude<GuideStep, "computer">,
  phones: readonly Phone[],
): readonly string[] =>
  phones.filter(({ tailscale }) => step === "home" || tailscale === "kept").map(({ name }) => name);
