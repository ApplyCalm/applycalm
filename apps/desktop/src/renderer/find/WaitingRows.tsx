// The rows of a list whose page is still read (DESIGN.md, Work rules: loading).

const TITLES = ["w-3/5", "w-2/5", "w-1/2", "w-3/5", "w-2/5"] as const;

/** Rows in the shape of the jobs to come. The line over them says what is at work. */
export function WaitingRows() {
  return (
    <ul aria-hidden="true" data-part="waiting-rows">
      {TITLES.map((width, at) => (
        <li key={at} className="flex items-start gap-2 border-b border-line py-3 ps-4 pe-2">
          <span className="size-4 shrink-0 rounded-chip bg-sunken" />
          <span className="flex min-w-0 flex-1 flex-col gap-2">
            <span className={`h-4 rounded-chip bg-sunken ${width}`} />
            <span className="h-3 w-4/5 rounded-chip bg-sunken" />
            <span className="h-3 w-2/3 rounded-chip bg-sunken" />
          </span>
        </li>
      ))}
    </ul>
  );
}
