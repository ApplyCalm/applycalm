// The currencies a salary may be in, by name in the app's language.
import type { Language } from "../../shared/settings.ts";

// The currencies in use, by ISO 4217 code. The platform's own list also names the ones that ended.
const IN_USE =
  "AED AFN ALL AMD AOA ARS AUD AWG AZN BAM BBD BDT BHD BIF BMD BND BOB BRL BSD BTN BWP BYN BZD CAD CDF CHF CLP CNY COP CRC CUP CVE CZK DJF DKK DOP DZD EGP ERN ETB EUR FJD FKP GBP GEL GHS GIP GMD GNF GTQ GYD HKD HNL HTG HUF IDR ILS INR IQD IRR ISK JMD JOD JPY KES KGS KHR KMF KPW KRW KWD KYD KZT LAK LBP LKR LRD LSL LYD MAD MDL MGA MKD MMK MNT MOP MRU MUR MVR MWK MXN MYR MZN NAD NGN NIO NOK NPR NZD OMR PAB PEN PGK PHP PKR PLN PYG QAR RON RSD RUB RWF SAR SBD SCR SDG SEK SGD SHP SLE SOS SRD SSP STN SYP SZL THB TJS TMT TND TOP TRY TTD TWD TZS UAH UGX USD UYU UZS VES VND VUV WST XAF XCD XCG XOF XPF YER ZAR ZMW".split(
    " ",
  );

/** A currency's name with its code, so a search finds it by either. */
export function currencyName(code: string, language: Language): string {
  const name = new Intl.DisplayNames(language, { type: "currency" }).of(code);
  return name === undefined || name === code ? code : `${name} (${code})`;
}

/** Every currency to pick from, by name. */
export const currencyChoices = (language: Language) =>
  IN_USE.map((code) => ({ value: code, label: currencyName(code, language) })).toSorted((a, b) =>
    a.label.localeCompare(b.label, language),
  );
