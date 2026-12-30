// What the lock screen says of the applications. The part of the app that draws it there has none of
// the app's own code, so it gets finished words.
import type { TFunction } from "i18next";
import { isolated } from "../isolated.ts";
import { isRightToLeft, type Language } from "../languages.ts";
import type { LinkView } from "../link/phone-link.ts";
import { atWorkIn } from "../screens/line-rows.ts";
import type { Need } from "../screens/need-lines.ts";
import { addressOf } from "./address.ts";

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

export interface Speech {
  readonly language: Language;
  readonly t: TFunction;
  /** What `need` asks of the person, as its row in Needs you says it. */
  readonly says: (need: Need) => string;
}

const cut = (text: string, most: number): string => {
  const letters = Array.from(text);
  return letters.length > most ? `${letters.slice(0, most - 1).join("")}…` : text;
};

/** The applications the agent works on now, each once, without those that wait for the person. */
function working({ waiting = [], line, atWork = [] }: Extract<LinkView, { state: "paired" }>) {
  const named = [
    ...(line === undefined ? [] : atWorkIn(line)),
    ...atWork.filter((one) => one.working === true),
  ];
  const seen = new Set(waiting.map(({ application }) => application));
  return named.filter(({ application }) => !seen.has(application) && seen.add(application));
}

type Named = Pick<Need, "application" | "company" | "role">;

const nameOf = ({ company, role }: Named, { t }: Speech) =>
  cut(company ?? role ?? t("needs.newApplication"), MOST_NAME);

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

function rowsOf(waiting: readonly Need[], works: readonly Named[], speech: Speech): readonly Row[] {
  const [first] = works;
  if (waiting.length === 0 && works.length === 1 && first !== undefined)
    return rowOf(first, false, onlyWords(first));
  const now = speech.t("applications.working");
  const job = ({ role }: Named) => cut(waiting.length > 0 ? now : (role ?? now), MOST_LETTERS);
  return [
    ...waiting.flatMap((need) => {
      const says = cut(speech.says(need), MOST_LETTERS);
      const name = nameOf(need, speech);
      return rowOf(need, true, waiting.length === 1 ? onlyWords(need, says) : { name, says });
    }),
    ...works.flatMap((one) => rowOf(one, false, { name: nameOf(one, speech), says: job(one) })),
  ];
}

function headingOf(needs: boolean, counted: readonly Named[], speech: Speech): string {
  const { t } = speech;
  const count = counted.length;
  const [only] = counted;
  if (only !== undefined && count === 1) {
    const name = isolated(nameOf(only, speech));
    return needs ? t("lockScreen.needsName", { name }) : t("lockScreen.worksName", { name });
  }
  const n = String(count);
  return needs ? t("lockScreen.needs", { count, n }) : t("lockScreen.works", { count, n });
}

/** What to show of `view`, or undefined where nothing works and nothing waits. */
export function contentOf(view: LinkView, speech: Speech): Content | undefined {
  if (view.state !== "paired") return undefined;
  const { language, t } = speech;
  const waiting = view.waiting ?? [];
  const works = working(view);
  const needs = waiting.length > 0;
  const counted: readonly Named[] = needs ? waiting : works;
  const [first] = counted;
  if (first === undefined) return undefined;
  const count = counted.length;
  const beyond = (most: number) => {
    const left = count - most;
    return left > 0 ? { more: t("lockScreen.more", { count: left, n: String(left) }) } : {};
  };
  return {
    heading: headingOf(needs, counted, speech),
    count: String(count),
    needs,
    opens: count === 1 ? addressOf(first.application) : addressOf(),
    rows: rowsOf(waiting, works, speech).slice(0, MOST_ROWS),
    ...beyond(MOST_ROWS),
    opened: { rows: MOST_OPENED, ...beyond(MOST_OPENED) },
    old: t("lockScreen.old"),
    fromRight: isRightToLeft(language),
  };
}
