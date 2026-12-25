import type { ReactNode } from "react";
import { CutText } from "../CutText.tsx";
import { ForkMark } from "./ForkMark.tsx";
import { RowName } from "./RowName.tsx";

/** One application in a quiet list of the sidebar: what the search found, or what settled. */
export interface QuietRow {
  readonly id: string;
  readonly menuName: string;
  readonly href: string;
  readonly role: string;
  /** When it last changed, already written in the person's language. */
  readonly when: string;
  readonly company: string;
  /** Done with, as a settled thread is in T3 Code, so its row is greyed. */
  readonly settled: boolean;
  /** The application this one is a fork of, in words. */
  readonly fork?: string;
  /** What it asks of the person now, such as a follow-up that is due. */
  readonly step?: ReactNode;
}

// T3 Code greys a settled thread's title until the pointer is on its row.
const ROLE = {
  open: "font-medium text-ink",
  settled: "text-ink-muted group-hover:text-ink",
} as const;

export function QuietJob({ row }: { readonly row: QuietRow }) {
  return (
    <span className="flex min-w-0 flex-1 flex-col text-small">
      <span className="flex items-baseline gap-2">
        <ForkMark words={row.fork} />
        <RowName id={row.id} name={row.role} className={row.settled ? ROLE.settled : ROLE.open} />
        <span className="min-w-5 shrink-0 text-end text-meta text-ink-muted tabular-nums group-hover:invisible group-focus-within:invisible">
          {row.when}
        </span>
      </span>
      {row.company || row.step ? (
        <span className="flex items-center gap-2">
          <CutText data-company="" text={row.company} className="min-w-0 flex-1 text-ink-muted" />
          {row.step}
        </span>
      ) : null}
    </span>
  );
}
