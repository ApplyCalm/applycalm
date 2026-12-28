// What ApplyCalm knows that speaks against an address the person is asked about. Your turn sets an
// address apart by these facts alone, and none of them says that another address is safe.
const LETTERS = /[a-z0-9]+/g;
/** Words a company's name has that its address mostly leaves out. */
const LEGAL = new Set(
  "the and inc ltd llc gmbh ag co corp corporation company group limited plc sa bv srl spa pty holding holdings international".split(
    " ",
  ),
);
/** Words that many names share or that a site of jobs has anyway, so none alone tells whose it is. */
const COMMON = new Set(
  [
    "national global united general first american european world worldwide digital new open smart modern future",
    "green black white north northern south southern east eastern west western central city state public",
    "apply application applications job jobs career careers work works working hiring hire recruiting recruitment",
    "recruiter talent talents staffing employment employer employers vacancy vacancies people team teams join about",
    "company companies energy media health healthcare medical care power water food foods home house travel",
    "education school schools university college learning research science sciences service services solution",
    "solutions system systems software technology technologies data cloud network networks security online market",
    "markets marketing capital partner partners consulting finance financial insurance bank banking trust studio",
    "studios lab labs design engineering industry industries industrial logistics transport foundation institute",
    "office agency association center centre community support business professional management",
  ].flatMap((line) => line.split(" ")),
);
/** A shorter name begins too many other words, and a shorter first word is a word of its own. */
const WHOLE_BELOW = 5;
/** What a country keeps before its code for its companies, schools and offices, as in co.uk. */
const UNDER_COUNTRY = new Set(
  "co com org net edu ac gov go gob or ne ltd plc me info biz".split(" "),
);
/** A folder for a language, a country or both, as en, en-us or pt_BR. */
const PLACE_FOLDER = /^[a-z]{2}(?:[-_][a-z]{2,4})?$/i;

/** The words of `text` in Latin letters and digits, with no accents. */
const wordsIn = (text: string): readonly string[] =>
  text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().match(LETTERS) ?? [];

/** The words of a name, with a letter that stands alone joined to its neighbour, as in J.P. Morgan. */
function nameWords(company: string): readonly string[] {
  const words: string[] = [];
  let letters = "";
  for (const word of wordsIn(company.replace(/['’‘ʼ`]/gu, ""))) {
    if (word.length === 1) letters += word;
    else {
      words.push(letters + word);
      letters = "";
    }
  }
  const last = words.pop();
  return last === undefined ? [letters].filter(Boolean) : [...words, last + letters];
}

/** Whether an address can show `company`: by its Latin letters, or by digits that are all of it. */
const comparable = (company: string): boolean => {
  const latin = wordsIn(company).join("");
  return /[a-z]/.test(latin) || (latin !== "" && !/\p{L}/u.test(company));
};

/** The parts of `host` its owner chose, without the public ending such as .com or .co.uk. */
function ownLabels(host: string): readonly string[] {
  const labels = host.replace(/\.$/, "").split(".");
  const country = /^[a-z]{2}$/.test(labels.at(-1) ?? "");
  const under = country && labels.length > 2 && UNDER_COUNTRY.has(labels.at(-2) ?? "");
  return labels.slice(0, under ? -2 : -1);
}

/** The words of each part of an address that could name someone, or none for what is no address. */
function partsOf(address: string): readonly (readonly string[])[] {
  const url = URL.parse(address);
  if (url === null) return [];
  // What follows the ? is not the site's own, and anyone can write a name there.
  const folders = url.pathname.split("/").filter((folder) => !PLACE_FOLDER.test(folder));
  return [...ownLabels(url.hostname), ...folders].map(wordsIn);
}

/** Each run of words of `part` from its place on, joined, from one word to all the rest. */
const joinedFrom = (part: readonly string[], at: number): readonly string[] =>
  part.slice(at).map((_, more) => part.slice(at, at + more + 1).join(""));

/** Whether `part` has `name` as whole words, whatever stands between them. */
const hasWhole = (part: readonly string[], name: string): boolean =>
  part.some((_, at) => joinedFrom(part, at).includes(name));

/** Whether a word of `part` begins `name`, which more words may follow, as in kestrellabsjobs. */
const hasStart = (part: readonly string[], name: string): boolean =>
  part.some((_, at) => part.slice(at).join("").startsWith(name));

const long = (name: string): boolean => name.length >= WHOLE_BELOW;

/**
 * Whether the host or the path of `address` has the name of `company`. Undefined where an address
 * can't show the name, as with one in Arabic letters. Whatever is in doubt counts as no.
 */
export function namesEmployer(company: string, address: string): boolean | undefined {
  if (!comparable(company)) return undefined;
  const parts = partsOf(address);
  const all = nameWords(company);
  const core = all.filter((word) => !LEGAL.has(word));
  const own = core.filter((word) => !COMMON.has(word));
  const joined = [all, core, own].filter(({ length }) => length > 1).map((words) => words.join(""));
  const whole = (name: string) => parts.some((part) => hasWhole(part, name));
  if (joined.some((name) => parts.some((part) => (long(name) ? hasStart : hasWhole)(part, name))))
    return true;
  const [first = ""] = own;
  // A name of one word is all there is of it, so a short one counts too, but never one letter.
  return (long(first) || (core.length === 1 && first.length > 1)) && whole(first);
}

export type AddressDoubt =
  /** The person took back their yes to it before. */
  | "takenBack"
  /** The person said of an earlier card that this is not the employer's site. */
  | "refused"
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
  readonly refused: boolean;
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
  const { again, refused, chosen, linked } = asked;
  return [
    ...(refused ? (["refused"] as const) : []),
    ...(again ? (["takenBack"] as const) : []),
    ...(chosen ? [] : (["found"] as const)),
    ...(linked === undefined ? (["notKnown"] as const) : []),
    ...(linked === false ? (["notLinked"] as const) : []),
    ...nameDoubt(asked),
  ];
}
