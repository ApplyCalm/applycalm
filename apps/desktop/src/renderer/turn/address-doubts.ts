// What ApplyCalm knows that speaks against an address the person is asked about. Your turn sets an
// address apart by these facts alone, and none of them says that another address is safe.
const LETTERS = /[a-z0-9]+/g;
/** Words a company's name has that its address mostly leaves out. */
const LEGAL =
  "the and inc ltd llc gmbh ag co corp corporation company group limited plc sa bv srl spa pty holding holdings international";
/** Words too many names share for one of them to tell whose address it is. */
const COMMON = "national global united general first american european world digital";
const FILLER = new Set(`${LEGAL} ${COMMON}`.split(" "));
/** A shorter name is part of too many other words. */
const WHOLE_BELOW = 5;

/** The words of `text` in Latin letters and digits, with no accents. */
const wordsIn = (text: string): readonly string[] =>
  text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().match(LETTERS) ?? [];

/** Whether an address can show `company`: by its Latin letters, or by digits that are all of it. */
const comparable = (company: string): boolean => {
  const latin = wordsIn(company).join("");
  return /[a-z]/.test(latin) || (latin !== "" && !/\p{L}/u.test(company));
};

/**
 * Whether the host or the path of `address` has the name of `company`. Undefined where an address
 * can't show the name, as with one in Arabic letters.
 */
export function namesEmployer(company: string, address: string): boolean | undefined {
  const all = wordsIn(company);
  if (!comparable(company)) return undefined;
  const url = URL.parse(address);
  // What follows the ? is not the site's own, and anyone can write a name there.
  const parts = wordsIn(url === null ? address : `${url.hostname} ${url.pathname}`);
  const has = (name: string) =>
    name.length < WHOLE_BELOW
      ? parts.includes(name)
      : parts.some(
          (_, at) => parts.slice(at).join("").startsWith(name) || parts[at]?.includes(name),
        );
  const own = all.filter((word) => !FILLER.has(word));
  const names = [all.join(""), own.join(""), own[0] ?? ""];
  return names.some((name) => name !== "" && has(name));
}

export type AddressDoubt =
  /** The person took back their yes to it before. */
  | "takenBack"
  /** The agent found the job, so its page is none the person chose. */
  | "found"
  /** No page the agent read for the job led there. */
  | "notLinked"
  /** ApplyCalm did not keep how the agent came to it. */
  | "notKnown"
  /** The employer's name is not in it. */
  | "noName"
  /** The employer's name has no Latin letters to look for in it. */
  | "notCompared"
  /** ApplyCalm knows no employer to compare it with. */
  | "noEmployer";

/** The address an application waits on, with the facts that speak against it, if any. */
export interface AskedAddress {
  readonly kind: "site" | "board" | "portal" | "frame";
  /** The host the person answers about, and when the agent asked, which the answer names. */
  readonly domain: string;
  readonly at: string;
  readonly address: string;
  /** The form is on Ashby, which saves each answer before Submit. */
  readonly ashby?: true;
  readonly doubts: readonly AddressDoubt[];
}

interface Asked {
  readonly company: string;
  readonly address: string;
  /** Whether a page the agent read led there. Undefined where nothing kept it. */
  readonly linked?: boolean | undefined;
  readonly again: boolean;
  /** Whether the person gave the job's link themselves. */
  readonly chosen: boolean;
}

function nameDoubt({ company, address }: Asked): readonly AddressDoubt[] {
  if (company.trim() === "") return ["noEmployer"];
  const named = namesEmployer(company, address);
  if (named === undefined) return ["notCompared"];
  return named ? [] : ["noName"];
}

/** Every fact that speaks against an address, for the person to read. */
export function addressDoubts(asked: Asked): readonly AddressDoubt[] {
  const { again, chosen, linked } = asked;
  return [
    ...(again ? (["takenBack"] as const) : []),
    ...(chosen ? [] : (["found"] as const)),
    ...(linked === undefined ? (["notKnown"] as const) : []),
    ...(linked === false ? (["notLinked"] as const) : []),
    ...nameDoubt(asked),
  ];
}
