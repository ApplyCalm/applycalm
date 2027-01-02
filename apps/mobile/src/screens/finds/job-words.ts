// The lines of one found job, and who gets what the person's one yes sends.
import { namesPay } from "@applycalm/core/job-groups";
import type {
  PhoneAgent,
  PhoneFound,
  PhoneLook,
  WhyOut,
} from "@applycalm/core/phone-link/find-jobs";
import type { TFunction } from "i18next";
import AGENTS from "../../agent-names.json" with { type: "json" };
import { isolated, joined } from "../../isolated.ts";
import type { Language } from "../../languages.ts";

/** The company, the place and the pay, or that the pay is not stated. */
export function aboutWords(t: TFunction, job: PhoneFound, language: Language): string {
  const { company, place, pay, missing } = job;
  // A wish for a pay that the posting is silent on says it already.
  const noPay = namesPay(missing) ? "" : t("findJobs.look.noPay");
  return joined(
    [company, place, pay === "" ? noPay : pay].filter((part) => part !== ""),
    language,
  );
}

/** Why a row is left out, or undefined where its gap or the person's no says it. */
export function reasonWords(t: TFunction, why: WhyOut | undefined): string | undefined {
  if (why === undefined || why.kind === "unfit" || why.kind === "saidNo") return undefined;
  const words = { what: isolated(why.what) };
  if (why.kind === "against") return t("findJobs.look.against", words);
  if (why.kind === "silent") return t("findJobs.out.isSilent", words);
  return why.kind === "requires"
    ? t("findJobs.out.isRequired", words)
    : t("findJobs.out.isMentioned", words);
}

/** One reason with how many jobs it holds for. */
function whyWords(t: TFunction, { kind, what }: WhyOut, count: number): string {
  const words = { n: String(count), what: isolated(what) };
  const all: Readonly<Record<WhyOut["kind"], string>> = {
    saidNo: t("findAgain.saidNoTo", { count, ...words }),
    unfit: t("findJobs.out.unfit", { count, ...words }),
    against: t("findJobs.out.against", { count, ...words }),
    requires: t("findJobs.out.requires", { count, ...words }),
    mentions: t("findJobs.out.mentions", { count, ...words }),
    silent: t("findJobs.out.silent", { count, ...words }),
  };
  return all[kind];
}

/** Why the jobs of Left out are there, each reason once and the most common first. */
export function leftOutWords(t: TFunction, jobs: readonly PhoneFound[]): readonly string[] {
  const counts = new Map<string, { readonly why: WhyOut; readonly count: number }>();
  for (const { why } of jobs) {
    if (why === undefined) continue;
    const key = `${why.kind} ${why.what}`;
    counts.set(key, { why, count: (counts.get(key)?.count ?? 0) + 1 });
  }
  const reasons = [...counts.values()];
  // The phone's engine has no toSorted (tests/engine.test.ts).
  const most = Math.max(0, ...reasons.map(({ count }) => count));
  return Array.from({ length: most }, (_none, at) =>
    reasons.filter(({ count }) => count === most - at),
  )
    .flat()
    .map(({ why, count }) => whyWords(t, why, count));
}

/** One thing the list is sorted by. */
export function filterWords(t: TFunction, filter: PhoneLook["filters"][number]): string {
  if ("wish" in filter) return filter.wish;
  const label = isolated(filter.label);
  if (filter.keep === "only") return t("finds.only", { label });
  return filter.keep === "plus"
    ? t("finds.notRequired", { label })
    : t("findJobs.look.out", { label });
}

/** The company behind an agent, or undefined where the person's account or settings decide it. */
export function vendorOf({ provider, model }: PhoneAgent): string | undefined {
  if (provider === "codex") return undefined;
  if (provider === "pi" || provider === "opencode") return model?.split("/")[0];
  return AGENTS.vendors[provider];
}

/** Who gets the profile and the postings, in the desktop's own words. */
export function recipientWords(t: TFunction, agent: PhoneAgent): string {
  const [name, vendor] = [AGENTS.names[agent.provider], vendorOf(agent)];
  if (vendor !== undefined) return t("findJobs.start.vendor", { vendor, name });
  return agent.provider === "codex"
    ? t("findJobs.start.codex", { name })
    : t("findJobs.start.settings", { name });
}
