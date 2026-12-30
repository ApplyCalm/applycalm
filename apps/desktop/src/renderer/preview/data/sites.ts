// The employer sites Maya confirmed before her details were typed on them.
import type { PolicyShown } from "../../../shared/managed-policy.ts";
import type { ConfirmedSite } from "../../../shared/settings-info.ts";
import { at } from "./time.ts";

/** The job board whose lists Maya let the AI read. */
export const LISTS = ["jobs.example.com"];

/** The career service that set up Maya's ApplyCalm, and where it keeps her AI off. */
export const POLICY: PolicyShown = {
  organization: "Harbour University Career Service",
  sites: ["portal.harbour-university.example", "talent.example.org"],
  guides: {
    used: ["Ashby", "Greenhouse"],
    changed: ["Lever"],
    off: ["iCIMS", "Oracle Taleo", "SAP SuccessFactors", "Workday"],
  },
  help: true,
};

export const SITES: readonly ConfirmedSite[] = [
  {
    id: "3",
    applicationId: "fernbrook",
    domain: "job-boards.greenhouse.io",
    company: "Fernbrook Analytics",
    roleTitle: "Senior Frontend Engineer",
    confirmedAt: at(9, 13).toISOString(),
  },
  {
    id: "2",
    applicationId: "kestrel",
    domain: "apply.workable.com",
    company: "Kestrel Maps",
    roleTitle: "Frontend Engineer, Maps",
    confirmedAt: at(8, 41).toISOString(),
  },
  {
    id: "1",
    applicationId: "tallbird",
    domain: "careers.tallbirdhealth.com",
    company: "Tallbird Health",
    roleTitle: "UI Engineer",
    confirmedAt: at(8, 2).toISOString(),
  },
];
