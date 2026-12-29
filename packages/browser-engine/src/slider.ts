// The number an act types onto the browser's own slider, checked before the page or the person hears
// of it (act.ts), as a slider moves any other number to the nearest one it can show. A change here is
// the owner's to read line by line (AGENTS.md, rule 28).
import type { ElementHandle } from "playwright-core";

/** The numbers a slider can show: from its least on, by its step, or any number when it has none. */
export interface SliderNumbers {
  readonly least: number;
  readonly most: number;
  readonly step?: number;
}

type Typed = { readonly number: string } | ({ readonly refused: "not_on_slider" } & SliderNumbers);

/** What the page wrote for a slider's ends, its step and its first number. */
export interface SliderWritten {
  readonly min: string | null;
  readonly max: string | null;
  readonly step: string | null;
  readonly value: string | null;
}

/** A decimal number, whole: `units` with its last `places` digits behind the point. */
interface Decimal {
  readonly units: bigint;
  readonly places: number;
}

// How HTML writes a number. One of more digits is no answer of a person's.
const NUMBER = /^(-?)(\d*)(?:\.(\d+))?(?:e([-+]?0*\d{1,3}))?$/i;
const MOST_LENGTH = 40;
// The agent writes none with a power of ten, which reads as another number than it says.
const POWER = /e/i;

function decimalOf(text: string | null): Decimal | undefined {
  const found = text === null || text.length > MOST_LENGTH ? null : NUMBER.exec(text);
  // A browser takes a number too large for it for none.
  if (found === null || !Number.isFinite(Number(text))) return undefined;
  const [, sign, whole = "", part = "", power = "0"] = found;
  if (whole + part === "") return undefined;
  // One too small for a browser is its zero.
  if (Number(text) === 0) return { units: 0n, places: 0 };
  const units = BigInt(`${whole}${part}`) * (sign === "-" ? -1n : 1n);
  const places = part.length - Number(power);
  return places < 0 ? { units: units * 10n ** BigInt(-places), places: 0 } : { units, places };
}

const whole = (units: number): Decimal => ({ units: BigInt(units), places: 0 });
const numberOf = (units: bigint, places: number) => Number(`${units}e-${places}`);

/** `named` as a slider writes it: with no zero that says nothing. */
function plain({ units, places }: Decimal): string {
  const digits = String(units < 0n ? -units : units).padStart(places + 1, "0");
  const point = digits.length - places;
  const part = digits.slice(point).replace(/0+$/, "");
  return `${units < 0n ? "-" : ""}${digits.slice(0, point)}${part === "" ? "" : `.${part}`}`;
}

/** The number `text` names as the slider of `written` shows it, or the numbers it can show. */
export function numberFor({ min, max, step, value }: SliderWritten, text: string): Typed {
  const from = decimalOf(min);
  const every = decimalOf(step);
  const any = step?.toLowerCase() === "any";
  // What HTML takes for each that the page left out or wrote as no number.
  const all = {
    least: from ?? whole(0),
    most: decimalOf(max) ?? whole(100),
    base: from ?? decimalOf(value) ?? whole(0),
    step: every !== undefined && every.units > 0n ? every : whole(1),
  };
  const named = POWER.test(text) ? undefined : decimalOf(text.trim());
  const places = Math.max(
    ...[all.least, all.most, all.base, all.step, named ?? whole(0)].map((one) => one.places),
  );
  const at = (one: Decimal) => one.units * 10n ** BigInt(places - one.places);
  const [least, base, by] = [at(all.least), at(all.base), any ? 1n : at(all.step)];
  const most = at(all.most) < least ? least : at(all.most);
  const past = (units: bigint) => (((units - base) % by) + by) % by;
  const [first, last] = [least + ((by - past(least)) % by), most - past(most)];
  // With no step between its ends, a slider shows any number between them.
  const steps = !any && first <= last;
  const ends = steps ? { least: first, most: last } : { least, most };
  const asked = named && at(named);
  const within = asked !== undefined && asked >= ends.least && asked <= ends.most;
  if (named !== undefined && within && (!steps || past(asked) === 0n))
    return { number: plain(named) };
  return {
    refused: "not_on_slider",
    least: numberOf(ends.least, places),
    most: numberOf(ends.most, places),
    ...(steps ? { step: numberOf(by, places) } : {}),
  };
}

/**
 * The number `text` names as `slider` writes it, or why it shows none such, and what it can show. The
 * page tells what it wrote and hears nothing of `text`, as the person may still say no to it.
 */
export async function numberOn(slider: ElementHandle, text: string): Promise<Typed> {
  // Playwright reads these in its isolated world. The page can replace its own getAttribute.
  const [min, max, step, value] = await Promise.all([
    slider.getAttribute("min"),
    slider.getAttribute("max"),
    slider.getAttribute("step"),
    slider.getAttribute("value"),
  ]);
  return numberFor({ min, max, step, value }, text);
}
