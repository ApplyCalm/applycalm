// What a phone's lock screen says of the applications. The phone says it while its app has the
// connection and the computer while it is closed, so both make it here. The part of the phone app
// that draws it has none of the app's own code, so it gets finished words.
import { addressOf } from "./app-address.ts";
import type { NeedsYou } from "./messages.ts";

/** How long after the last word of it the lock screen says that it may be out of date. */
export const OLD_MS = 5 * 60_000;
/** Soon enough before that to say it again, while nothing changed. */
export const RENEW_MS = 4 * 60_000;

/** As many as an iPhone's lock screen has the height for, under the heading. */
const MOST_ROWS = 3;
/** What the opened place beside the camera shows whole in the 160 points the system gives it. */
const MOST_OPENED = 2;
/** What fits a line of the widest iPhone. The system takes 4 KB in all. */
const MOST_LETTERS = 60;
/** Of a name, so that what it needs has room beside it. */
const MOST_NAME = 24;

interface Row {
  /** What a tap on it opens the app with. */
  readonly address: string;
  readonly name: string;
  /** What the person can do, or which job the agent works on. */
  readonly says?: string;
  readonly needs: boolean;
}

export interface Content {
  readonly heading: string;
  /** How many the heading speaks of. Beside the camera, a name would hide the phone's signs. */
  readonly count: string;
  /** Whether anything waits for the person. */
  readonly needs: boolean;
  /** What a tap on the heading opens the app with: the one application it counts, or the list where
   * it counts more. */
  readonly opens: string;
  readonly rows: readonly Row[];
  /** How many more the heading counts than the rows name. */
  readonly more?: string;
  /** How many of the rows the opened place beside the camera takes, and how many more there are. */
  readonly opened: { readonly rows: number; readonly more?: string };
  /** What stands there in place of `more` once nobody can vouch for it. */
  readonly old: string;
  readonly fromRight: boolean;
}

/** The applications it speaks of, as the computer tells a phone of them. */
export interface AtWork {
  readonly waiting: NeedsYou["waiting"];
  readonly line?: NeedsYou["line"];
  readonly atWork?: NeedsYou["atWork"];
}
export type Need = NeedsYou["waiting"][number];
type Line = NonNullable<NeedsYou["line"]>;

/** The words of one language, which each app has in its own message file. */
export interface LockScreenWords {
  readonly fromRight: boolean;
  /** What `need` asks of the person, where there are words for it. */
  readonly says: (need: Need) => string | undefined;
  readonly newApplication: string;
  /** What the agent does with one that is named beside those that wait. */
  readonly working: string;
  /** The heading of the only one, by its name, which comes in marks that keep its direction. */
  readonly needsName: (name: string) => string;
  readonly worksName: (name: string) => string;
  readonly needs: (count: number) => string;
  readonly works: (count: number) => string;
  readonly more: (count: number) => string;
  readonly old: string;
}

/** Every application of the line that the agent works on now. */
export const atWorkIn = ({ running, alsoRunning = [] }: Line) =>
  running === null ? [] : [running, ...alsoRunning];

const isolated = (text: string): string => `\u2068${text}\u2069`;

const cut = (text: string, most: number): string => {
  const letters = Array.from(text);
  return letters.length > most ? `${letters.slice(0, most - 1).join("")}…` : text;
};

/** The applications the agent works on now, each once, without those that wait for the person. */
export function working({ waiting, line, atWork = [] }: AtWork) {
  const named = [
    ...(line === undefined ? [] : atWorkIn(line)),
    ...atWork.filter((one) => one.working === true),
  ];
  const seen = new Set(waiting.map(({ application }) => application));
  return named.filter(({ application }) => !seen.has(application) && seen.add(application));
}

type Named = Pick<Need, "application" | "company" | "role">;

const nameOf = ({ company, role }: Named, { newApplication }: LockScreenWords) =>
  cut(company ?? role ?? newApplication, MOST_NAME);

type Words = Pick<Row, "name" | "says">;

const rowOf = ({ application }: Named, needs: boolean, words: Words | undefined): readonly Row[] =>
  words === undefined ? [] : [{ address: addressOf(application), ...words, needs }];

/** Of the only one, whose name is in the heading: the job, and what the person can do. */
function onlyWords({ company, role }: Named, says?: string): Words | undefined {
  if (company === null || role === null) return says === undefined ? undefined : { name: says };
  return says === undefined
    ? { name: cut(role, MOST_LETTERS) }
    : { name: cut(role, MOST_NAME), says };
}

function rowsOf(
  waiting: readonly Need[],
  works: readonly Named[],
  words: LockScreenWords,
): readonly Row[] {
  const [first] = works;
  if (waiting.length === 0 && works.length === 1 && first !== undefined)
    return rowOf(first, false, onlyWords(first));
  const now = words.working;
  const job = ({ role }: Named) => cut(waiting.length > 0 ? now : (role ?? now), MOST_LETTERS);
  return [
    ...waiting.flatMap((need) => {
      const asks = words.says(need);
      const says = asks === undefined ? undefined : cut(asks, MOST_LETTERS);
      if (waiting.length === 1) return rowOf(need, true, onlyWords(need, says));
      return rowOf(need, true, { name: nameOf(need, words), ...(says !== undefined && { says }) });
    }),
    ...works.flatMap((one) => rowOf(one, false, { name: nameOf(one, words), says: job(one) })),
  ];
}

function headingOf(needs: boolean, counted: readonly Named[], words: LockScreenWords): string {
  const count = counted.length;
  const [only] = counted;
  if (only === undefined || count > 1) return needs ? words.needs(count) : words.works(count);
  const name = isolated(nameOf(only, words));
  return needs ? words.needsName(name) : words.worksName(name);
}

/** What the content speaks of, by a name for each thing that waits and each application at work. */
export const aboutOf = (applications: AtWork): readonly string[] => [
  ...applications.waiting.map(({ application, key }) => `${application} ${key}`),
  ...working(applications).map(({ application }) => application),
];

/** What to show of `applications`, or undefined where nothing works and nothing waits. */
export function contentOf(applications: AtWork, words: LockScreenWords): Content | undefined {
  const { waiting } = applications;
  const works = working(applications);
  const needs = waiting.length > 0;
  const counted: readonly Named[] = needs ? waiting : works;
  const [first] = counted;
  if (first === undefined) return undefined;
  const count = counted.length;
  const beyond = (most: number) => {
    const left = count - most;
    return left > 0 ? { more: words.more(left) } : {};
  };
  return {
    heading: headingOf(needs, counted, words),
    count: String(count),
    needs,
    opens: count === 1 ? addressOf(first.application) : addressOf(),
    rows: rowsOf(waiting, works, words).slice(0, MOST_ROWS),
    ...beyond(MOST_ROWS),
    opened: { rows: MOST_OPENED, ...beyond(MOST_OPENED) },
    old: words.old,
    fromRight: words.fromRight,
  };
}
