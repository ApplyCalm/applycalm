import { Search, X } from "lucide-react";
import { type KeyboardEvent, useRef } from "react";
import { FOCUS, IconButton } from "./Button.tsx";
import { Icon } from "./Icon.tsx";
import { inputDirection } from "./input-direction.ts";

/** "small" is the sidebar's, as tall as T3 Code's sidebar search. */
const SIZES = { usual: "h-9 text-body", small: "h-8 text-small" } as const;

interface SearchFieldProps {
  /** The field's name, read aloud. */
  readonly label: string;
  /** What to search by, shown while the field is empty. */
  readonly placeholder: string;
  readonly value: string;
  /** Called with the text after each change. */
  readonly onChange: (value: string) => void;
  readonly size?: keyof typeof SIZES;
  readonly maxLength?: number;
  /** The name of a button at the field's end that empties it once it holds text, as T3 Code's. */
  readonly clearName?: string | undefined;
}

/**
 * A search box over a list, as T3 Code's search boxes are: a text field named as a search box,
 * which Escape empties. Its text may be in either language, so it takes its own direction.
 */
export function SearchField(props: SearchFieldProps) {
  const { label, placeholder, value, onChange, size = "usual", clearName } = props;
  const input = useRef<HTMLInputElement>(null);
  function clear(): void {
    onChange("");
    input.current?.focus();
  }
  function key(event: KeyboardEvent): void {
    if (event.key !== "Escape") return;
    // An Escape that ends an Arabic or other input method's word leaves the search as it is.
    if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) {
      event.stopPropagation();
      return;
    }
    if (value === "") return;
    // The Escape empties the search alone, so a sidebar shown over the panes stays.
    event.preventDefault();
    event.stopPropagation();
    clear();
  }
  return (
    <div className={`relative flex items-center ${size === "small" ? "w-full" : "max-w-sm"}`}>
      <Icon icon={Search} className="pointer-events-none absolute start-3 text-ink-muted" />
      {/* Its text may run against the page's direction, so both ends keep the icon's room. */}
      <input
        ref={input}
        type="text"
        role="searchbox"
        dir={inputDirection(value)}
        aria-label={label}
        placeholder={placeholder}
        maxLength={props.maxLength}
        value={value}
        onChange={(event) => onChange(event.currentTarget.value)}
        onKeyDown={key}
        className={`w-full rounded-control border border-line-strong bg-surface px-9 placeholder:text-ink-muted ${SIZES[size]} ${FOCUS}`}
      />
      {clearName === undefined || value === "" ? null : (
        <IconButton
          icon={X}
          name={clearName}
          size="small"
          className="absolute end-2"
          onClick={clear}
          onKeyDown={key}
        />
      )}
    </div>
  );
}
