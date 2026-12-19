import type { Combobox } from "@base-ui/react/combobox";
import { type RefObject, useLayoutEffect, useRef, useState } from "react";
import type { Item } from "./picker-models.ts";

interface Highlight {
  readonly key: string;
  readonly view: string;
  readonly query: string;
  readonly index: number;
}

// Base UI keeps a row index across refreshes. Reset it if a different model takes that row,
// or Enter and Alt+Down could act on a provider the person never chose.
export function useModelHighlight(
  view: string,
  query: string,
  input: RefObject<HTMLInputElement | null>,
) {
  const previous = useRef<Highlight | undefined>(undefined);
  const [revision, reset] = useState(0);
  // Typing can leave the same row highlighted. Base UI then sends no highlight event.
  useLayoutEffect(() => {
    const last = previous.current;
    if (last) previous.current = { ...last, view, query };
  }, [view, query]);
  useLayoutEffect(() => {
    if (revision) input.current?.focus();
  }, [input, revision]);
  const highlight = (
    item: Item | undefined,
    { reason, index }: Combobox.Root.HighlightEventDetails,
  ) => {
    const last = previous.current;
    if (
      item &&
      reason === "none" &&
      last?.view === view &&
      last.query === query &&
      last.index === index &&
      last.key !== item.key &&
      input.current === document.activeElement
    ) {
      previous.current = undefined;
      reset((value) => value + 1);
    } else previous.current = item && { key: item.key, view, query, index };
  };
  return { revision, highlight };
}
