import { GitFork } from "lucide-react";
import { Icon } from "../Icon.tsx";

/** Marks a row as a fork, in the words given. A row that is no fork has none. */
export function ForkMark({ words }: { readonly words: string | undefined }) {
  if (words === undefined) return null;
  return (
    <span data-fork="" title={words} className="flex shrink-0 self-center text-ink-muted">
      <Icon icon={GitFork} />
      <span className="sr-only">{words}</span>
    </span>
  );
}
