/** The first letter as a reader sees it, so a letter with a mark stays whole. */
function firstLetter(text: string): string {
  const letters = new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text);
  for (const { segment } of letters) return segment;
  return "";
}

/** The company's initial on a small grey tile. A tint per company would read as a status, red as a
 * failure and amber as an application that needs the person. The app fetches no logos (DESIGN.md). */
export function CompanyInitial({ company }: { readonly company: string }) {
  return (
    <span
      aria-hidden="true"
      className="grid size-5 shrink-0 place-items-center rounded-chip bg-lit text-meta leading-none font-medium group-hover:bg-raised group-aria-[current=true]:bg-raised text-ink-muted"
    >
      {firstLetter(company)}
    </span>
  );
}
