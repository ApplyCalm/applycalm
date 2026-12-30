// Public forms of Oracle Recruiting Cloud and SAP SuccessFactors, and of employers in
// nineteen countries (ENGINEERING §2.4). They are scored as any site's, with no playbook.
import { form, type OwnForm } from "./own-forms.ts";

const oracle = (name: string, asks: number, host: string, job: string): OwnForm =>
  form(
    `oracle-${name}`,
    asks,
    `https://${host}.oraclecloud.com/hcmUI/CandidateExperience/en/sites/${job}/apply/email`,
  );

/**
 * Chosen on 2026-12-24 from public search results. A visitor sees the email and the box for the
 * terms. What comes after needs a code sent by email, so no copy goes further.
 */
export const ORACLE_FORMS: readonly OwnForm[] = [
  oracle("dubai-holding", 2, "esbe.fa.em8", "CX_1001/job/114473"),
  oracle("maaden", 2, "fa-epod-saasfaprod1.fa.ocs", "CX/job/9862"),
  oracle("d360", 2, "fa-erqw-saasfaprod1.fa.ocs", "D360BankCareerPage/job/90572"),
  oracle("photon", 1, "fa-ertb-saasfaprod1.fa.ocs", "CX_2001/job/27716"),
  oracle("regions", 2, "hcgn.fa.us2", "CX_1/job/50815"),
  oracle("zamil", 2, "elzx.fa.em2", "CX_2001/job/15416"),
  oracle("nz-affairs", 2, "fa-eqqg-saasfaprod1.fa.ocs", "CX_1001/job/1003170"),
  oracle("cummins", 2, "fa-espx-saasfaprod1.fa.ocs", "CX_1/job/2443936"),
  oracle("sainsburys", 2, "hdhe.fa.em3", "CX/job/400100884"),
  oracle("itv", 2, "fa-euup-saasfaprod1.fa.ocs", "CX_1/job/1693"),
];

/** The page that makes an account at `company`, with its own site for the look of the page. */
const sap = (
  name: string,
  asks: number,
  company: { readonly id: string; readonly on: string; readonly lang: string },
  ...hosts: readonly string[]
): OwnForm =>
  form(
    `sap-${name}`,
    asks,
    `https://${company.on}/career?company=${company.id}&lang=${company.lang}&career_ns=home&login_ns=register&navBarLevel=MY_PROFILE`,
    "rmkcdn.successfactors.com",
    ...hosts,
  );

/**
 * Chosen the same day and way, in five languages. A visitor sees the page that makes an account.
 * Its passwords and its button for the terms are the person's, so they are left out of the count.
 */
export const SAP_FORMS: readonly OwnForm[] = [
  sap(
    "benteler",
    6,
    { id: "BENTELER", on: "career5.successfactors.eu", lang: "de_DE" },
    "career.benteler.jobs",
  ),
  sap(
    "halliburton",
    6,
    { id: "HALprod", on: "career4.successfactors.com", lang: "es_MX" },
    "jobs.halliburton.com",
  ),
  sap(
    "stef",
    5,
    { id: "stefinfoP", on: "career5.successfactors.eu", lang: "fr_FR" },
    "apply.stef.jobs",
  ),
  sap(
    "nmbs",
    5,
    { id: "nmbsnation", on: "career2.successfactors.eu", lang: "nl_NL" },
    "jobs.belgiantrain.be",
  ),
  sap(
    "sanlam",
    6,
    { id: "sanlamlifeP2", on: "career5.successfactors.eu", lang: "en_GB" },
    "careers.sanlamcloud.co.za",
  ),
  sap(
    "anz",
    7,
    { id: "anzbanking", on: "career10.successfactors.com", lang: "en_GB" },
    "careers.anz.com",
  ),
  sap(
    "checkers",
    4,
    { id: "checkersdr", on: "career8.successfactors.com", lang: "en_US" },
    "apply.checkers.com",
  ),
  sap(
    "associated",
    5,
    { id: "associated", on: "career8.successfactors.com", lang: "en_US" },
    "careers.ap.org",
  ),
  sap("cpc", 7, { id: "CPC", on: "career4.successfactors.com", lang: "en_US" }, "jobs.cpchem.com"),
];

/**
 * Chosen the same day for their spread, before any of them was filled: employers' own pages and
 * small local systems, no two of one country. Where a birth date or an ID that only the person may
 * give holds a step, the count ends with that step.
 */
export const WORLD_FORMS: readonly OwnForm[] = [
  form("construint", 7, "https://www.construint.es/trabaja-con-nosotros/"),
  form(
    "bewerbermanagement",
    14,
    "https://bewerbermanagement.net/de/jobposting/a58dd30dedf292db5bd9a50da505c34befe5fd5a4/apply",
    "jobs-cdn.b-ite.com",
  ),
  form(
    "ernest-turc",
    5,
    "https://www.ernest-turc.com/nous-rejoindre-ernest-turc/",
    "ajax.aspnetcdn.com",
  ),
  {
    ...form("porland", 9, "https://kariyer.porland.com/basvuru", "cdn.tailwindcss.com"),
    opens: ["Devam et"],
  },
  form("aktex", 8, "https://trabalheconosco.aktex.com.br/"),
  form("meiken", 13, "https://www.meikenkogyo.com/recruit/entry/"),
  form("mitra", 15, "https://mitra-ku.com/lamar/umum", "cdn.tailwindcss.com"),
  form(
    "langmaster",
    5,
    "https://careers.langmaster.edu.vn/don-ung-tuyen",
    "langmaster-storage.s3.ap-southeast-1.amazonaws.com",
  ),
  {
    ...form(
      "afenet",
      13,
      "https://afenetnigeria.net/vacancy/hr/career_reg.php",
      "maxcdn.bootstrapcdn.com",
    ),
    unmarked: true,
  },
  form("advws", 13, "https://www.advws.com/apply-job-online/"),
  form("formanet", 9, "https://www.formanetsrl.it/lavora-con-noi/"),
  form(
    "hof-hasharon",
    9,
    "https://hof-hasharon.co.il/%D7%98%D7%95%D7%A4%D7%A1-%D7%94%D7%92%D7%A9%D7%AA-%D7%9E%D7%95%D7%A2%D7%9E%D7%93%D7%95%D7%AA/",
    "plugins.binaa.co.il",
  ),
  form("nordcompany", 9, "https://www.nordcompany.ru/karera/anketa-soiskatelya/"),
  form("wamech", 6, "https://www.wamech.com/o-firmie/kariera/aplikuj-online/"),
  form("solexland", 46, "https://reqinfo.solexland.com/", "pingomesh.solexland.com"),
  form(
    "gs1mexico",
    6,
    "https://www.gs1mexico.org/oferta_laboral",
    "js.hsforms.net",
    "forms.hsforms.com",
    "forms-na1.hsforms.com",
  ),
  // Both boxes are required, and only the page's script says so.
  {
    ...form("khvatec", 2, "https://www.khvatec.com/ko/company/careers/apply/agreement"),
    unmarked: true,
  },
  {
    ...form("skarb", 22, "https://www.skarb.com.ua/application-form"),
    unmarked: true,
    // The passport and the employment book are the person's.
    theirs: ["Паспорт", "Серія", "Номер", "Дата видачі", "Орган, що видав"],
  },
  // Its form fades in as it comes into view, so a picture of the page and most reads lack its consent.
  form("hordijk", 5, "https://hordijk.nl/sollicitatie-formulier/", "kit.fontawesome.com"),
];
