import { ACCOUNT_COLOURS, type AccountColour } from "../../shared/settings.ts";

/** A company's colour, always the same one, so a person finds its rows again at a glance. */
export function companyColour(company: string): AccountColour {
  const name = company.normalize("NFC").trim().replace(/\s+/gu, " ").toLowerCase();
  let sum = 0;
  for (const letter of name) sum = (sum * 31 + (letter.codePointAt(0) ?? 0)) % 1_000_003;
  return ACCOUNT_COLOURS[sum % ACCOUNT_COLOURS.length] ?? "blue";
}
