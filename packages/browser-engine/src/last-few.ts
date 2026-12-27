// One read of a page asks for the elements of the same few texts about twelve times, and finding the
// words over each field's group is most of a read's own work. So the last few are kept in memory.

const MOST_KEPT = 4;

/** `workOut`, which works out each of the last few texts once, unless it is given `more` than one. */
export function rememberingLast<More, Out>(
  workOut: (text: string, more?: More) => Out,
): (text: string, more?: More) => Out {
  const kept = new Map<string, { readonly out: Out }>();
  return (text, more) => {
    if (more !== undefined) return workOut(text, more);
    const known = kept.get(text) ?? { out: workOut(text) };
    kept.set(text, known);
    for (const oldest of [...kept.keys()].slice(0, -MOST_KEPT)) kept.delete(oldest);
    return known.out;
  };
}
