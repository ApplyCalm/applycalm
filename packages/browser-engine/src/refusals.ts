// Why an act (act.ts) stopped, for reasons past the guard's own (ARCHITECTURE §4.4).
import type { Element } from "./guard/act.ts";
import type { OptionAt } from "./options.ts";
import type { SliderNumbers } from "./slider.ts";

/** What an act is about to change: the element as the page shows it now, and its frame's address. */
export interface ActAt {
  readonly address: string;
  readonly control: Element;
  /** The option it chooses in a page's own <select>. */
  readonly option?: OptionAt;
}

/**
 * Why an act that needs the person's yes stopped. `waits_for_yes`: they have not answered yet.
 * `not_allowed`: they said no. `no_yes_came`: the question went unanswered. `changed_since_yes`:
 * the page no longer shows what they said yes to.
 */
export type YesRefusal = "waits_for_yes" | "not_allowed" | "no_yes_came" | "changed_since_yes";

/**
 * `not_read`: the tab's page has not been read since it came. `page_box`: a box that waits for the
 * person holds the page. `not_a_file`: an upload names no
 * regular file. `no_such_option`: the <select> has no option of that value or label.
 * `answer_not_kept`: a button or an option was pressed, and the page does not show it as the answer.
 * `part_not_opened`: the heading of a closed part was pressed, and still says that it is closed.
 * `focus_taken`: the page moved the focus on from the element, as a notice does until it is answered.
 * `read_only`: the box takes no typing, also once it has the focus, and no day was picked for it.
 * `only_suggests`: the field takes any text, and the browser only suggests some, so nothing is chosen.
 */
export type EngineRefusal =
  | "no_page"
  | "not_read"
  | "page_box"
  | "not_a_file"
  | "no_such_option"
  | "field_changed"
  | "answer_not_kept"
  | "part_not_opened"
  | "focus_taken"
  | "read_only"
  | "only_suggests";

/** The field a button opened takes files of these types alone, and the upload's is of another. */
export interface TypesRefusal {
  readonly refused: "other_file_type";
  readonly takes: string;
}

/** A refusal that tells the agent which numbers the page takes. */
export type NumbersRefusal =
  /** The numbers of a slider that cannot show the one the agent typed. */
  | ({ readonly refused: "not_on_slider" } & SliderNumbers)
  /**
   * The year at which the calendar of a box that takes no typing opened, and the month ApplyCalm turned
   * it to when it had no more time for it (calendar.ts).
   */
  | {
      readonly refused: "read_only";
      readonly shownYear: number;
      readonly reached?: { readonly year: number; readonly month: number };
    };
