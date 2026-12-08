// Made-up: Maya's profile. Every entry a CV in the preview cites is here, and her skills list
// React and not Vue, as Orchard Lane's fit card says.
import type { CvUse, Entry, Job, Profile } from "../model.ts";
import { CVS } from "./cvs.ts";
import { EMAIL, PHONE } from "./time.ts";

/** Each CV of the preview and the entries its lines cite. */
const CV_USES: readonly CvUse[] = CVS.map((cv) => ({
  id: cv.id,
  name: cv.name,
  rows: [...new Set(cv.sections.flatMap((section) => section.lines.map((line) => line.entry)))],
}));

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
  // A club an import found in a CV, which has no job on the profile.
  others: [
    {
      id: "code-club",
      company: "Northgate Code Club",
      name: "Saturday coding club",
      text: "Taught HTML and CSS to twenty teenagers every Saturday for two years.",
      useInCvs: true,
      skills: ["Teaching"],
    },
  ],
  studies: [
    {
      id: "computer-science",
      what: "BSc Computer Science",
      where: "Harbourside University",
      from: 2015,
      to: 2019,
    },
  ],
  certifications: [
    {
      id: "web-accessibility",
      name: "Web accessibility specialist",
      issuer: "Inclusive Web Institute",
      year: 2021,
    },
  ],
  skills: ["TypeScript", "React", "Design systems", "Accessibility", "jQuery", "Teaching"],
  cvs: CV_USES,
};

/** A first run's profile: nothing saved yet. */
export const EMPTY_PROFILE: Profile = {
  jobs: [],
  others: [],
  studies: [],
  certifications: [],
  skills: [],
  cvs: [],
};

/** An entry of the profile, with the job it belongs to. */
export function findEntry(id: string): { readonly job: Job; readonly entry: Entry } | undefined {
  for (const job of PROFILE.jobs)
    for (const entry of job.entries) if (entry.id === id) return { job, entry };
  return undefined;
}
