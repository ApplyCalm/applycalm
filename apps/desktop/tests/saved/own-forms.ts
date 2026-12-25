// The public forms of the main score (ENGINEERING §2.4): employers' own sites, and application
// systems ApplyCalm has no playbook for.
import type { SavedForm } from "./forms.ts";

/** A form of an unknown site, with the hosts its page needs scripts and data from. */
export interface OwnForm extends SavedForm {
  readonly hosts: readonly string[];
  /**
   * How many required questions are the agent's, counted from pictures of the form and set against
   * the marks in its page. The person's own are left out: an ID, a birth date, a video, a photo.
   */
  readonly asks: number;
  /** The buttons a person presses for the form to show, as the guard gives them any "Apply". */
  readonly opens?: readonly string[];
  /** The buttons that end a step but say that they send, which the person presses too. */
  readonly presses?: readonly string[];
  /** Whether the run adds an entry to each part with an Add button, and counts its questions. */
  readonly adds?: boolean;
  /**
   * Whether the page marks none of what it requires. An agent then answers all it is asked, so the
   * run does too, and every question that is the agent's counts.
   */
  readonly unmarked?: boolean;
  /**
   * The labels of questions only the person may answer, such as a passport's. The run leaves them,
   * and they are out of the count.
   */
  readonly theirs?: readonly string[];
}

/** Where sites load public libraries from, whose scripts draw their lists and dates. */
const LIBRARIES = [
  "ajax.googleapis.com",
  "cdn.jsdelivr.net",
  "cdnjs.cloudflare.com",
  "code.jquery.com",
  "unpkg.com",
];

/** A form whose page needs scripts from its own site, the common libraries and `hosts`. */
export const form = (
  name: string,
  asks: number,
  address: string,
  ...hosts: readonly string[]
): OwnForm => ({
  name,
  asks,
  address,
  hosts: [new URL(address).host, ...LIBRARIES, ...hosts],
});

/**
 * Chosen on 2026-12-22 for their spread, before any of them was filled: five in Arabic and five in
 * English, from councils, schools, a hospital, a charity and companies, some in several steps.
 */
export const OWN_FORMS: readonly OwnForm[] = [
  form("ofoq", 8, "https://ofoq.org.sa/%D8%A7%D9%84%D8%AA%D9%88%D8%B8%D9%8A%D9%81/"),
  form("miti", 5, "https://miti.edu.sa/job.php"),
  form("alruwais", 6, "https://www.alruwais.com.sa/ar/job-application.html"),
  form("yamamah", 8, "https://yu.edu.sa/employment-application-form-ar/?lang=ar"),
  form("makkah-medical", 8, "https://mmc.med.sa/employment-form"),
  form("barking", 17, "https://www.lbbd.gov.uk/form/apply-for-loaders-job"),
  form("winthrop", 10, "https://winthropma.gov/FormCenter/Human-Resources-11/Job-Application-139"),
  form("london-churchill", 90, "https://jobs.lcuck.ac.uk/ApplyForJob?vid=104"),
  form(
    "jetbrains",
    5,
    "https://www.jetbrains.com/careers/jobs/apply-anyway/",
    "resources.jetbrains.com",
  ),
  form("gulf-exchange", 7, "https://gulfexchange.com.qa/careers/"),
];

/** Chosen the same day and way: ten systems, three of the forms in Arabic. */
export const OTHER_FORMS: readonly OwnForm[] = [
  form(
    "workable",
    7,
    "https://apply.workable.com/clusus/j/0661D708A3/apply/",
    "dcvxs6ggqztsa.cloudfront.net",
  ),
  form(
    "smartrecruiters",
    6,
    "https://jobs.smartrecruiters.com/oneclick-ui/company/JobsForHumanity/publication/1f2d1698-1e4b-4e9a-b110-55c63b64f465?dcr_ci=JobsForHumanity",
    "js-www.smartrecruiters.com",
    "css-www.smartrecruiters.com",
  ),
  form(
    "breezy",
    3,
    "https://truleo.breezy.hr/p/50139240dccf-support-engineer/apply",
    "assets-cdn.breezy.hr",
  ),
  {
    ...form("bamboohr", 15, "https://semaphore.bamboohr.com/careers/44", "staticfe.bamboohr.com"),
    opens: ["Apply for This Job"],
  },
  form(
    "pinpoint",
    10,
    "https://workwithus.pinpointhq.com/en/postings/72a4d698-b0dc-4976-ab4a-ba1e0e63db2e/applications/new",
    "d2n5ied94mazop.cloudfront.net",
  ),
  form(
    "jazzhr",
    5,
    "https://fsiservices.applytojob.com/apply/dMDPFKhBDC/Customer-Support-Specialist",
  ),
  form(
    "teamtailor",
    10,
    "https://adaptiveteams.teamtailor.com/jobs/8659925-customer-support-representative/applications/new",
    "assets-aws.teamtailor-cdn.com",
  ),
  form("odoo", 4, "https://united-office.odoo.com/jobs/apply/ceo-1"),
  form("tally", 15, "https://tally.so/r/VpzZ2l"),
  form("jotform", 24, "https://form.jotform.com/200103638653448", "cdn.jotfor.ms"),
];
