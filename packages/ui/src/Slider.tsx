import { FOCUS } from "./Button.tsx";

/** The line itself is the box's own fill, thinner than the box, which takes a press above and below it. */
const TRACK = "appearance-none bg-line-strong bg-clip-content py-3.5 rounded-control";
const THUMB =
  "[&::-webkit-slider-thumb]:size-4 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-accent disabled:[&::-webkit-slider-thumb]:bg-line-strong";

interface SliderProps {
  readonly label: string;
  /** From 0 to `max`, in whole steps. */
  readonly value: number;
  readonly max: number;
  /** The value in words, for a screen reader. */
  readonly said: string;
  readonly onChange: (value: number) => void;
}

/**
 * A place along a line that starts at the line of text's start. The browser's own range takes the
 * arrow keys, Home and End, and turns with the direction.
 */
export function Slider({ label, value, max, said, onChange }: SliderProps) {
  return (
    <input
      type="range"
      aria-label={label}
      aria-valuetext={said}
      min={0}
      max={max}
      value={value}
      disabled={max === 0}
      onChange={(event) => onChange(event.currentTarget.valueAsNumber)}
      className={`h-8 min-w-0 flex-1 cursor-pointer disabled:cursor-default ${TRACK} ${THUMB} ${FOCUS}`}
    />
  );
}
