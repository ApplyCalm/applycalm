import { Search } from "lucide-react";
import type { KeyboardEvent } from "react";
import { FOCUS } from "./Button.tsx";
import { Icon } from "./Icon.tsx";

interface SearchFieldProps {
  /** The field's name, read aloud. */
  readonly label: string;
  /** What to search by, shown while the field is empty. */
  readonly placeholder: string;
  readonly value: string;
  /** Called with the text after each change. */
  readonly onChange: (value: string) => void;
}

/**
 * A search box over a list, as T3 Code's search boxes are: a text field named as a search box,
 * which Escape empties. Its text may be in either language, so it takes its own direction.
 */
export function SearchField({ label, placeholder, value, onChange }: SearchFieldProps) {
  function key(event: KeyboardEvent<HTMLInputElement>): void {
    // An Escape that ends an Arabic or other input method's word leaves the search as it is.
    if (event.key !== "Escape" || event.nativeEvent.isComposing || value === "") return;
    event.preventDefault();
    onChange("");
  }
  return (
    <div className="relative flex max-w-sm items-center">
      <Icon icon={Search} className="pointer-events-none absolute start-3 text-ink-muted" />
      {/* Its text may run against the page's direction, so both ends keep the icon's room. */}
      <input
        type="text"
        role="searchbox"
        dir="auto"
        aria-label={label}
        placeholder={placeholder}
        value={value}
        onChange={(event) => onChange(event.currentTarget.value)}
        onKeyDown={key}
        className={`h-9 w-full rounded-control border border-line-strong bg-surface px-9 text-body placeholder:text-ink-muted ${FOCUS}`}
      />
    </div>
  );
}
