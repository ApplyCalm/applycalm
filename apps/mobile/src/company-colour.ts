// The colour of a company's initial. It is the one the desktop gives the same company, so a person
// finds it again on either screen (apps/desktop/src/renderer/applications/company-colour.ts).

export const COMPANY_COLOURS = ["blue", "teal", "green", "amber", "red", "pink", "purple"] as const;
export type CompanyColour = (typeof COMPANY_COLOURS)[number];

export function companyColour(company: string): CompanyColour {
  const name = company.normalize("NFC").trim().replace(/\s+/gu, " ").toLowerCase();
  let sum = 0;
  for (const letter of name) sum = (sum * 31 + (letter.codePointAt(0) ?? 0)) % 1_000_003;
  return COMPANY_COLOURS[sum % COMPANY_COLOURS.length] ?? "blue";
}

/** The letter a company is shown by. */
export const initialOf = (company: string): string =>
  (Array.from(company.trim())[0] ?? "").toUpperCase();
