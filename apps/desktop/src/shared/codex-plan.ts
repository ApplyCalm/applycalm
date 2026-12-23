// The plan Codex says a ChatGPT account has, by the names T3 Code shows (CodexProvider.ts).
import { Schema } from "effect";

export const CodexPlanSchema = Schema.Literals([
  "free",
  "go",
  "plus",
  "pro",
  "proLite",
  "proMax",
  "business",
  "businessPremium",
  "enterprise",
  "edu",
  "other",
]);
export type CodexPlan = typeof CodexPlanSchema.Type;

const PLANS = new Map<string, CodexPlan>([
  ["free", "free"],
  ["go", "go"],
  ["plus", "plus"],
  ["pro", "pro"],
  ["prolite", "proLite"],
  ["promax", "proMax"],
  ["team", "business"],
  ["business", "business"],
  ["self_serve_business_usage_based", "business"],
  ["self_serve_business_prolite", "businessPremium"],
  ["ent26", "enterprise"],
  ["enterprise", "enterprise"],
  ["enterprise_cbp_automation", "enterprise"],
  ["enterprise_cbp_usage_based", "enterprise"],
  ["edu", "edu"],
  ["edu_plus", "edu"],
  ["edu_pro", "edu"],
]);

/** The plan Codex's `planType` names, "other" for one ApplyCalm has no word for, or null for none. */
export const planOf = (planType: string | null): CodexPlan | null =>
  planType === null ? null : (PLANS.get(planType) ?? "other");
