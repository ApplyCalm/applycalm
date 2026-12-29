// Whether an element is still the one the agent read, asked just before an act (act.ts). A change
// here is the owner's to read line by line (AGENTS.md, rule 28).
import type { Page } from "playwright-core";
import type { Seen } from "./elements.ts";
import { stillDrawn } from "./labelled.ts";
import { isOwnRef } from "./labelled-refs.ts";
import { asRead } from "./own-words.ts";

/** How long the page has to show the element by the role and name of the read. */
const NAMED_MS = 1000;

// The roles of the elements an act presses or opens by script, each checked just before.
const PRESSED_ROLES = ["button", "checkbox", "combobox", "radio", "switch"] as const;

interface Named {
  readonly tab: Page;
  readonly act: { readonly ref: string };
  readonly seen: Seen;
}

/**
 * Whether the element of `ref` still has the role and name the agent read, so a page that changes
 * it in place gets no press meant for another. It asks Playwright, as a new snapshot of the element
 * would make every other ref of the read name nothing. `inside` holds the words the guard judged
 * inside a list with no name.
 */
export async function stillNamed(
  { tab, act: { ref }, seen }: Named,
  inside: readonly string[] = [],
): Promise<boolean> {
  if (isOwnRef(ref)) return stillDrawn(tab, ref);
  const role = PRESSED_ROLES.find((one) => one === seen.role);
  if (role === undefined) return false;
  // A read leaves out a name past 900 characters, so one it shows none of has none or a long one.
  const name = seen.name === "" ? /^$|^.{901}/s : seen.name;
  const named = (one: string | RegExp) => tab.getByRole(role, { name: one, exact: true });
  // Playwright's read leaves out a name a list takes from its own parts. The guard judged them.
  const own = seen.name === "" ? inside.map(asRead) : [];
  const either = [...own, own.join(" ")].filter((one) => one !== "");
  const any = either.reduce((all, one) => all.or(named(one)), named(name));
  const same = tab.locator(`aria-ref=${ref}`).and(any);
  try {
    await same.waitFor({ state: "attached", timeout: NAMED_MS });
    return true;
  } catch {
    // The page renamed it, or its frame moved on, so the ref names nothing the agent read.
    return false;
  }
}
