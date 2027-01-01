// Made-up forms in the shape of four application systems that need an account, and of a form whose
// parts open one at a time, for the score of ENGINEERING §2.4. No copy of a real one of the four may
// be made, as each stands behind a sign-in. The guides that docs/research/application-systems.md
// lists give the steps, the questions and the buttons. How a real page marks its lists for a screen
// reader is a guess.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { OwnForm } from "./own-forms.ts";

const PATH = "/apply";
const hostOf = (system: string) => `${system}-shape.example`;

const shape = (
  system: string,
  asks: number,
  person: Pick<OwnForm, "opens" | "adds" | "presses">,
): OwnForm => ({
  name: `${system}-shape`,
  address: `https://${hostOf(system)}${PATH}`,
  hosts: [hostOf(system)],
  asks,
  ...person,
});

/** Each with one job, one school and one language added where it has a part for them. */
export const SHAPES: readonly OwnForm[] = [
  shape("workday", 28, { opens: ["Apply", "Apply Manually", "Create Account"], adds: true }),
  shape("icims", 16, {
    opens: ["Apply for this job online"],
    presses: ["Next", "Submit Profile", "Submit"],
  }),
  shape("taleo", 21, {
    opens: ["New User"],
    presses: Array.from({ length: 5 }, () => "Save and Continue"),
  }),
  // Its form opens with each part closed.
  shape("successfactors", 19, { opens: ["Apply now", "Create Account"], adds: true }),
  // No system's: an accordion that closes each part as the next one opens.
  shape("accordion", 8, {}),
];

/** The page of the made-up form at `address`, whatever step it asks for, or nothing. */
export function shapeAt(address: string): string | undefined {
  const { host, pathname } = new URL(address);
  const found = SHAPES.find(({ hosts }) => hosts.includes(host));
  if (found === undefined || pathname !== PATH) return undefined;
  const file = `${found.name.replace("-shape", "")}.html`;
  return readFileSync(join(import.meta.dirname, "shapes", file), "utf8");
}
