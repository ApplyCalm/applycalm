// A calendar that no lists turn, as its page draws it now: the month its title says, the column its
// days start in, and its arrows (calendar.ts). A change here is the owner's to read line by line
// (AGENTS.md, rule 28).
import type { ElementHandle, JSHandle } from "playwright-core";
import type { Month } from "./calendar-arrows.ts";
import type { Fields, Numbers } from "./calendar-page.ts";
import {
  calendarAround,
  type DaysOn,
  firstColumn,
  type Near,
  readParts,
  yearChains,
} from "./calendar-parts.ts";
import { arrowIn } from "./calendar-proof.ts";
import { titleIn } from "./calendar-title.ts";
import type { Way } from "./calendar-words.ts";

/** Keeps a handle until the act or the turn it was made for ends. */
export type Keep = <H extends JSHandle>(handle: H) => H;

/** A day on its page, and the digits that page writes it in. */
export interface Cell {
  readonly on: ElementHandle;
  readonly word: string;
}

/** One month of days as the page draws it now. */
export interface Days {
  /** The part of the page that shows `day`, when the month has it. */
  readonly cell: (day: number) => Promise<Cell | null>;
}

/** One whose title says its year and its month. */
export interface Turning extends Month, Days {
  /** Its parts and the state they stand in, when all of it is one calendar's (calendar-parts.ts). */
  readonly near: () => Promise<JSHandle<Near> | undefined>;
}

/** The month of days `on` that a page drew for `box`, and what stands around them and stood before. */
export interface Drawn {
  readonly box: ElementHandle;
  readonly on: {
    readonly [K in keyof DaysOn]: DaysOn[K] extends number ? number : JSHandle<DaysOn[K]>;
  };
  readonly fields: JSHandle<Fields>;
  readonly before: JSHandle<Numbers>;
}

/** What the title over the days that `drawn` holds says of them, when one does. */
export async function turningOf(
  { box, on, fields, before }: Drawn,
  keep: Keep,
): Promise<Omit<Turning, "cell"> | undefined> {
  const { reader, numbers, at, days } = on;
  const chains = keep(await box.evaluateHandle(yearChains, on));
  const said = await chains.evaluate((found) => found.said.map((chain) => [...chain]));
  const found = titleIn(said, days);
  if (found === undefined) return undefined;
  const { title, places } = found;
  const column = await numbers.evaluate(firstColumn, { reader, at });
  const near = async () => {
    const asked = { days: on, fields, chains, places, before };
    const around = keep(await box.evaluateHandle(calendarAround, asked));
    const read = keep(await around.evaluateHandle(readParts, asked));
    return (await read.evaluate(({ scope }) => scope !== null)) ? read : undefined;
  };
  return { ...title, days, column, near };
}

/** The one part of the calendar `near` that turns it `way`, when all that it says proves that. */
export async function arrowOn(
  near: JSHandle<Near>,
  way: Way,
  keep: Keep,
): Promise<ElementHandle | null> {
  const place = arrowIn(await near.evaluate(({ read }) => read.map((one) => ({ ...one }))), way);
  if (place === undefined) return null;
  return keep(await near.evaluateHandle(({ parts }, at) => parts[at], place)).asElement();
}
