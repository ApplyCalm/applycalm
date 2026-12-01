// Made-up: Maya's profile. Every entry a CV in the preview cites is here, and her skills list
// React and not Vue, as Orchard Lane's fit card says.
import type { Entry, Job, Profile } from "../model.ts";
import { EMAIL, PHONE } from "./time.ts";

export const PROFILE: Profile = {
  contact: {
    name: "Maya Haddad",
    headline: "Senior frontend engineer",
    email: EMAIL,
    phone: PHONE,
    place: "London, UK",
    notice: "One month",
    links: ["maya-haddad.example.com"],
    rightToWork: ["UK and the EU, no sponsorship needed"],
    languages: ["Arabic, native", "English, fluent"],
  },
  jobs: [
    {
      id: "lumen-atlas",
      company: "Lumen Atlas",
      role: "Senior frontend engineer",
      from: 2022,
      entries: [
        {
          id: "charting-library",
          name: "Charting library",
          text: "Built the charting library behind the analytics dashboard, used by 40,000 accounts.",
          useInCvs: true,
          skills: ["TypeScript", "React"],
        },
        {
          id: "design-system",
          name: "Design system",
          text: "Led the design system used by four product teams.",
          useInCvs: true,
          skills: ["React", "Design systems"],
        },
        {
          id: "checkout",
          name: "Checkout",
          text: "Built the checkout and the order history, and moved card entry to the payment provider's hosted fields, which took checkout out of PCI DSS scope for stored card data.",
          useInCvs: true,
          skills: ["React", "TypeScript"],
        },
        {
          id: "accessibility-audits",
          name: "Accessibility audits",
          text: "Ran accessibility audits of the dashboard against WCAG 2.2 AA, and fixed what they found.",
          useInCvs: true,
          skills: ["Accessibility"],
        },
      ],
    },
    {
      id: "corvid-studio",
      company: "Corvid Studio",
      role: "Frontend engineer",
      from: 2019,
      to: 2022,
      entries: [
        {
          id: "clinic-booking",
          name: "Clinic booking",
          text: "Built the booking flow for 30 dental clinics, used by 12,000 patients a month.",
          useInCvs: true,
          skills: ["React", "TypeScript"],
        },
        {
          id: "storefront",
          name: "Storefront",
          text: "Maintained the jQuery storefront for a furniture retailer.",
          useInCvs: true,
          skills: ["jQuery"],
        },
      ],
    },
  ],
  studies: [
    { what: "BSc Computer Science", where: "Harbourside University", from: 2015, to: 2019 },
  ],
  skills: ["TypeScript", "React", "Design systems", "Accessibility", "jQuery"],
};

/** A first run's profile: nothing saved yet. */
export const EMPTY_PROFILE: Profile = { jobs: [], studies: [], skills: [] };

/** An entry of the profile, with the job it belongs to. */
export function findEntry(id: string): { readonly job: Job; readonly entry: Entry } | undefined {
  for (const job of PROFILE.jobs)
    for (const entry of job.entries) if (entry.id === id) return { job, entry };
  return undefined;
}
