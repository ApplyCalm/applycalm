// What the guide to Tailscale knows of each step (TailscaleGuide.tsx). It ticks what this computer
// has seen, and it sees no more than its own address and the phones that come to it.
import type { Phone, PhonesAway, PhonesView } from "../../../shared/phones.ts";

export const GUIDE_STEPS = ["computer", "signIn", "phone", "home", "outside"] as const;
export type GuideStep = (typeof GUIDE_STEPS)[number];

/** The phone heard this computer's address on Tailscale. */
export const hasAddress = ({ tailscale }: Phone): boolean =>
  tailscale === "told" || tailscale === "came";

/** The phone has Tailscale on with the same account, as it came that way. */
export const hasCome = ({ tailscale }: Phone): boolean => tailscale === "came";

/** The steps that are done, those of the phones once each phone did them. */
export function stepsDone({
  tailscale,
  phones,
}: Pick<PhonesView, "tailscale" | "phones">): ReadonlySet<GuideStep> {
  const each = (did: (phone: Phone) => boolean) => phones.length > 0 && phones.every(did);
  const done: Record<GuideStep, boolean> = {
    computer: tailscale,
    signIn: tailscale,
    phone: each(hasCome),
    home: each(hasAddress),
    outside: each(hasCome),
  };
  return new Set(GUIDE_STEPS.filter((step) => done[step]));
}

/** What stands under the step at home: what keeps phones from it, or how each phone stands. */
export function homeStep({
  access: { state },
  tailscale,
  phones,
}: PhonesView): "accessOff" | "noWay" | "noPhone" | "unknown" | "phones" {
  if (state === "off" || state === "offNotSaved") return "accessOff";
  if (state !== "on") return "noWay";
  if (phones.length === 0) return "noPhone";
  return tailscale ? "phones" : "unknown";
}

/** Whether Away from home does the same without Tailscale: with one switch, or already. */
export function serverLine(away: PhonesAway | null): "off" | "on" | undefined {
  if (away === null) return undefined;
  if (away.choice !== "on") return "off";
  return away.trouble === undefined ? "on" : undefined;
}
