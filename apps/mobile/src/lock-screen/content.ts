// What the lock screen says of the applications. The part of the app that draws it there has none of
// the app's own code, so it gets finished words.
import type { TFunction } from "i18next";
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

interface Row {
  /** What a tap on it opens the app with. */
  readonly address: string;
  readonly name: string;
  /** What the person can do, or that the agent works on it. */
  readonly says: string;
  readonly needs: boolean;
}

export interface Content {
  readonly heading: string;
  /** What the heading counts, for the place beside the camera. */
  readonly count: string;
  /** Whether anything waits for the person. */
  readonly needs: boolean;
  /** What a tap on the heading opens the app with: the one application it counts, or the list where
   * it counts more. */
  readonly opens: string;
  readonly rows: readonly Row[];
  /** How many more there are than the rows name. */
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

const cut = (text: string): string => {
  const letters = Array.from(text);
  return letters.length > MOST_LETTERS ? `${letters.slice(0, MOST_LETTERS - 1).join("")}…` : text;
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

/** What to show of `view`, or undefined where nothing works and nothing waits. */
export function contentOf(view: LinkView, { language, t, says }: Speech): Content | undefined {
  if (view.state !== "paired") return undefined;
  const waiting = view.waiting ?? [];
  const works = working(view);
  const needs = waiting.length > 0;
  const count = needs ? waiting.length : works.length;
  if (count === 0) return undefined;
  const nameOf = ({ company, role }: Pick<Need, "company" | "role">) =>
    cut(company ?? role ?? t("needs.newApplication"));
  const rows = [
    ...waiting.map((need) => ({
      address: addressOf(need.application),
      name: nameOf(need),
      says: cut(says(need)),
      needs: true,
    })),
    ...works.map((one) => ({
      address: addressOf(one.application),
      name: nameOf(one),
      says: t("applications.working"),
      needs: false,
    })),
  ];
  const beyond = (most: number) => {
    const left = rows.length - most;
    return left > 0 ? { more: t("lockScreen.more", { count: left, n: String(left) }) } : {};
  };
  const n = String(count);
  return {
    heading: needs ? t("lockScreen.needs", { count, n }) : t("lockScreen.works", { count, n }),
    count: n,
    needs,
    opens: count === 1 ? (rows[0]?.address ?? addressOf()) : addressOf(),
    rows: rows.slice(0, MOST_ROWS),
    ...beyond(MOST_ROWS),
    opened: { rows: MOST_OPENED, ...beyond(MOST_OPENED) },
    old: t("lockScreen.old"),
    fromRight: isRightToLeft(language),
  };
}
