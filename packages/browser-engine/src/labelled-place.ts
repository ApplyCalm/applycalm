// Where the controls a page hides stand among the lines of a read (labelled.ts), as the page says
// where the element of each line with a ref stands to them.
import { Schema } from "effect";
import type { Frame, Page } from "playwright-core";
import { allOf, type Found, ofPage } from "./labelled-found.ts";
import { sidesOnPage } from "./labelled-page.ts";
import {
  type Placed,
  placeAt,
  refsIn,
  type Spot,
  type TreeLine,
  twinPlace,
} from "./labelled-tree.ts";
import { withElement } from "./links.ts";

// What the page's own code answers is parsed.
const readSides = Schema.decodeUnknownSync(Schema.NullOr(Schema.String));

/** Asks where the element of a ref stands to each control of a frame, or nothing once it went. */
type Asks = (ref: string) => Promise<string | undefined>;

function askerOf(tab: Page, { pairs, said, tools }: Found): Asks {
  const inTree = said.map((each) => each.inTree);
  const asked = new Map<string, ReturnType<Asks>>();
  const ask: Asks = async (ref) => {
    // Found with no wait, as a read asks this of many lines and starts again when one went.
    const element = await tab.$(`aria-ref=${ref}`);
    if (element === null) return undefined;
    try {
      const sides = readSides(await element.evaluate(sidesOnPage, { tools, pairs, inTree }));
      if (sides === null) throw new Error("The page kept back where its controls stand");
      return sides;
    } finally {
      await element.dispose();
    }
  };
  return (ref) => {
    const answer = asked.get(ref) ?? ask(ref);
    asked.set(ref, answer);
    return answer;
  };
}

/** Where the control at `at` stands in the lines `around` holds, or nothing once a line went. */
async function spotOf(
  lines: readonly TreeLine[],
  around: TreeLine | undefined,
  at: number,
  ask: Asks,
): Promise<Spot | undefined> {
  const under = refsIn(lines, around);
  // The lines stand in the page's order, so half of them are left out at each step.
  let [from, to] = [0, under.length];
  while (from < to) {
    const middle = Math.floor((from + to) / 2);
    const line = under[middle];
    const side = line?.ref === undefined ? undefined : (await ask(line.ref))?.[at];
    if (line === undefined || side === undefined) return undefined;
    if (side === "i") return { own: line };
    if (side === "h") return spotOf(lines, line, at, ask);
    if (side === "b") from = middle + 1;
    else to = middle;
  }
  return { around, before: under[from - 1], after: under[from] };
}

/** The line of the frame `frame` in a read of `tab`, which holds the frame's own lines. */
async function lineOf(tab: Page, frame: Frame, lines: readonly TreeLine[]) {
  for (const line of lines) {
    if (line.role !== "iframe" || line.ref === undefined) continue;
    const shown = await withElement(tab, line.ref, async (element) => {
      const inside = await element.contentFrame();
      return inside === frame;
    });
    if (!shown.gone && shown.value) return line;
  }
  return undefined;
}

/** Which of the controls of one role in one spot of the tree the one at `at` is, and of how many. */
function nthOf({ said }: Found, spots: readonly (Spot | undefined)[], at: number) {
  const same = said.flatMap(({ role, inTree }, index) => {
    const [one, other] = [spots[index], spots[at]];
    const beside = one?.before === other?.before && one?.around === other?.around;
    // One with a line of its own is none of the lines that stand there without a ref.
    return inTree && one?.own === undefined && beside && role === said[at]?.role ? [index] : [];
  });
  return { nth: same.indexOf(at), of: same.length };
}

async function placesIn(
  tab: Page,
  found: Found,
  lines: readonly TreeLine[],
  refs: readonly string[],
): Promise<Placed[] | undefined> {
  const main = found.frame === tab.mainFrame();
  const inside = main ? undefined : await lineOf(tab, found.frame, lines);
  // The read shows nothing of a frame that has no line.
  if (!main && inside === undefined) return [];
  const ask = askerOf(tab, found);
  const spots = await allOf(found.said.map((_, at) => spotOf(lines, inside, at, ask)));
  const placed: Placed[] = [];
  for (const [at, { role, name, marks, inTree, groups }] of found.said.entries()) {
    const [spot, ref] = [spots[at], refs[at]];
    if (spot === undefined || ref === undefined) return undefined;
    // Playwright gave it a ref of its own, as it took room since.
    if (inTree && spot.own !== undefined) continue;
    const place = inTree ? twinPlace(lines, spot, { role, ...nthOf(found, spots, at) }) : undefined;
    placed.push({
      control: { ref, role, name, marks },
      place: place ?? placeAt(lines, { ...spot, groups }, role),
    });
  }
  return placed;
}

/**
 * Each control of `found` in its place among `lines`, none when its page breaks what tells where
 * they stand, or nothing once a line went.
 */
export const placedIn = (
  tab: Page,
  found: Found,
  lines: readonly TreeLine[],
  refs: readonly string[],
): Promise<Placed[] | undefined> => ofPage(found.frame, placesIn(tab, found, lines, refs), []);
