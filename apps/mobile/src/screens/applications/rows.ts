// The rows of Applications: what each says of its application, and which of them a choice or a
// search shows. The words agree with Needs you, as both come from the same message.
import type { NeedsYou } from "@applycalm/core/phone-link/messages";
import type { Listed } from "@applycalm/core/phone-side/application-list";
import { plain } from "@applycalm/core/phone-side/plain";
import { atWorkIn } from "@applycalm/core/phone-link/lock-screen";
import { type LineRow, lineRows } from "@applycalm/core/phone-side/line-rows";
import { type NeedLine, needLines } from "@applycalm/core/phone-link/need-lines";
import { askedOn } from "@applycalm/core/phone-side/needs";

export type Status = Listed["status"];

type Says =
  | { readonly kind: "needs"; readonly lines: readonly NeedLine[] }
  | { readonly kind: "working" }
  | { readonly kind: "inLine"; readonly says: LineRow["says"] }
  /** The posting closed before the person applied. */
  | { readonly kind: "closed" }
  | { readonly kind: "status"; readonly status: Status };

export interface Row extends Listed {
  readonly says: Says;
}

/** What the computer said last of what waits and what is at work. */
interface Said {
  readonly waiting: NeedsYou["waiting"];
  readonly line?: NeedsYou["line"] | undefined;
  readonly atWork?: NeedsYou["atWork"] | undefined;
}

/** The computer's rows with what it said last of those at work. */
export function joined(rows: readonly Listed[], { waiting, line, atWork = [] }: Said): Row[] {
  const needs = new Map(waiting.map((need) => [need.application, need]));
  const inLine = new Map(
    (line === undefined ? [] : lineRows(line)).map((row) => [row.application, row]),
  );
  const working = new Set(atWork.flatMap((one) => (one.working === true ? [one.application] : [])));
  for (const { application } of line === undefined ? [] : atWorkIn(line)) working.add(application);
  const saysOf = ({ application, status, closed }: Listed): Says => {
    const [need, entry] = [needs.get(application), inLine.get(application)];
    if (need !== undefined && !askedOn(need.kind, entry && true))
      return { kind: "needs", lines: needLines(need) };
    if (entry !== undefined) return { kind: "inLine", says: entry.says };
    if (working.has(application)) return { kind: "working" };
    return closed === true ? { kind: "closed" } : { kind: "status", status };
  };
  return rows.map((row) => ({ ...row, says: saysOf(row) }));
}

/** The choices that always stand over the list, and one from behind More. */
export type Choice = "all" | "needsYou" | "working" | "sent";
export type Chosen = Choice | OtherStatus;

/** What a row can say with no choice of its own. `needsYou` has one, and a closed posting's row
 * says that it closed in place of its status. */
const OTHERS = [
  "inbox",
  "inProgress",
  "ready",
  "closed",
  "applied",
  "interview",
  "offer",
  "archived",
] as const;
export type OtherStatus = (typeof OTHERS)[number];

const SENT: ReadonlySet<Status> = new Set(["applied", "interview", "offer"]);

function fits({ says, status }: Row, chosen: Chosen): boolean {
  if (chosen === "all") return status !== "archived";
  // One stays after its phone was removed, though nothing of it waits.
  if (chosen === "needsYou")
    return says.kind === "needs" || (says.kind === "status" && says.status === "needsYou");
  if (chosen === "working") return says.kind === "working" || says.kind === "inLine";
  if (chosen === "sent") return SENT.has(status);
  if (chosen === "closed") return says.kind === "closed";
  return status === chosen;
}

/** The rows of a choice that hold every word of the search. A search of All looks in Archived too,
 * as a person who searches does not know where the application went. */
export function chosenRows(rows: readonly Row[], chosen: Chosen, typed: string): Row[] {
  const words = plain(typed).split(/\s+/).filter(Boolean);
  const everywhere = chosen === "all" && words.length > 0;
  return rows.filter((row) => {
    if (!everywhere && !fits(row, chosen)) return false;
    const text = plain(`${row.company ?? ""} ${row.role ?? ""}`);
    return words.every((word) => text.includes(word));
  });
}

/** How many applications each choice has, whatever the person searches for. */
export function countsOf(rows: readonly Row[]): Readonly<Record<Choice, number>> {
  const count = (choice: Choice) => rows.filter((row) => fits(row, choice)).length;
  return {
    all: count("all"),
    needsYou: count("needsYou"),
    working: count("working"),
    sent: count("sent"),
  };
}

/** The choices behind More that have an application, and the chosen one in any case. */
export function othersOf(
  rows: readonly Row[],
  chosen: Chosen,
): { readonly status: OtherStatus; readonly count: number }[] {
  return OTHERS.map((status) => ({
    status,
    count: rows.filter((row) => fits(row, status)).length,
  })).filter(({ status, count }) => count > 0 || status === chosen);
}
