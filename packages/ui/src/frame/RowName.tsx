import { createContext, type KeyboardEvent, use, useRef } from "react";
import { CutText } from "../CutText.tsx";

/** How the sidebar renames an application in its own row, as T3 Code renames a thread. */
export interface Renaming {
  /** The application whose row is a field now. */
  readonly id: string | undefined;
  /** The field's name, read aloud. */
  readonly label: string;
  readonly maxLength: number;
  readonly onStart: (id: string) => void;
  /** Ends it with the name typed, or with undefined to leave the name as it was. */
  readonly onEnd: (name: string | undefined) => void;
}

export const RenamingContext = createContext<Renaming | undefined>(undefined);

/** Finds the field, which takes the focus from the menu that asked for it. */
export const NAME_FIELD = "[data-part=name-field]";

/** Mounted only while its row is renamed, so each rename starts from the name shown. */
function NameField({ name, renaming }: { readonly name: string; readonly renaming: Renaming }) {
  // Enter and Escape take the field away, and the blur that brings must not save again.
  const ended = useRef(false);
  // The agent can give the job its role meanwhile, so words left as they were name nothing.
  const opened = useRef(name);
  const end = (typed: string | undefined) => {
    if (ended.current) return;
    ended.current = true;
    renaming.onEnd(typed === opened.current ? undefined : typed);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    event.stopPropagation();
    // Chromium gives the Enter that picks an input method's candidate key code 229.
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (event.key !== "Enter" && event.key !== "Escape") return;
    event.preventDefault();
    const row = event.currentTarget.closest("li");
    end(event.key === "Enter" ? event.currentTarget.value : undefined);
    // The row is a link again once React has drawn it, and it takes the focus its field had.
    queueMicrotask(() => row?.querySelector("a")?.focus());
  };
  return (
    <input
      autoFocus
      data-part="name-field"
      type="text"
      dir="auto"
      defaultValue={name}
      aria-label={renaming.label}
      maxLength={renaming.maxLength}
      onFocus={(event) => event.currentTarget.select()}
      onKeyDown={onKeyDown}
      onBlur={(event) => end(event.currentTarget.value)}
      className="-my-px box-content h-[1lh] min-w-0 flex-1 rounded-control border border-accent bg-surface px-0.5 font-medium text-ink outline-none"
    />
  );
}

interface RowNameProps {
  readonly id: string;
  readonly name: string;
  readonly className: string;
}

/** An application's name in its row, or the field that changes it. */
export function RowName({ id, name, className }: RowNameProps) {
  const renaming = use(RenamingContext);
  if (renaming?.id === id) return <NameField name={name} renaming={renaming} />;
  return <CutText data-role="" text={name} className={`min-w-0 flex-1 ${className}`} />;
}
