// The skills of a CV and their order. No storage here, so the CV's form reads it in the page too.

/**
 * The skills a CV prints: its entries' skills, each once, those the person ordered first. An
 * ordered skill that no entry names any more prints nothing.
 */
export function cvSkills(
  order: readonly string[],
  shown: readonly { readonly skills: readonly string[] }[],
): string[] {
  const named = new Set(shown.flatMap((entry) => entry.skills));
  return [...new Set([...order.filter((skill) => named.has(skill)), ...named])];
}
