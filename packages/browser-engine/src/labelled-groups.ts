// The names of the groups a page has an element in, as its own marks give them, so the guard knows
// the question of a control the page hides wherever its line stands in the read (labelled.ts). It
// runs in the page, so it calls nothing outside.
import type { Elements } from "./labelled-look.ts";
import type { Kit } from "./written.ts";

/** The names of the groups `element` stands in, the outermost first. */
export type GroupsOf = (element: unknown) => string[];

// The elements a browser gives the role of a group without the page saying it.
export const GROUP_TAGS = "fieldset, details, form, section, dialog, table, ul, ol, menu, search";

export function groupsOnPage({
  kit,
  elements,
  groups,
}: {
  kit: Kit;
  elements: Elements;
  /** The selector of every element that is a group. */
  groups: string;
}): GroupsOf {
  const { call, charge, labelledBy } = kit;
  const textOf = (node: unknown): string => {
    const text = call("Node", "textContent", node);
    if (typeof text !== "string") return "";
    charge(text.length);
    return text;
  };
  const read = (group: unknown): string[] => {
    if (!elements.is(group, groups)) return [];
    const [title, label] = ["title", "aria-label"].map((name) =>
      call("Element", "getAttribute", group, name),
    );
    const heads = ":scope > legend, :scope > caption, :scope > summary";
    const head = textOf(call("Element", "querySelector", group, heads));
    // An element may be named by its ids and by the page's script, which give the same ones.
    const named = [...new Set(labelledBy(group))].map(textOf).join(" ").trim();
    return [title, head, label, named].flatMap((name) =>
      typeof name === "string" && name.trim() !== "" ? [name] : [],
    );
  };
  // Each group is read once, as many controls stand in the same one.
  const known = new Map<unknown, string[]>();
  const namesOf = (group: unknown): string[] => {
    const names = known.get(group) ?? read(group);
    known.set(group, names);
    return names;
  };
  return (element) => elements.around(element).slice(1).toReversed().flatMap(namesOf);
}
