interface UsageBarProps {
  readonly share: number;
  readonly mark?: number;
  /** The limit is reached, so the bar takes the colour of the icon beside its words. */
  readonly full?: boolean;
}

/**
 * A thin bar filled to `share`, from 0 to 1. The words beside it say the same. The line at `mark`
 * keeps a gap of the panel's ground on both sides, so it stands out on a filled bar too.
 */
export function UsageBar({ share, mark, full = false }: UsageBarProps) {
  return (
    <span
      aria-hidden="true"
      className="relative block h-2 w-full rounded-full bg-lit inset-ring inset-ring-line"
    >
      <span
        className={`absolute inset-y-0 start-0 rounded-full ${full ? "bg-attention-icon" : "bg-link"} ${share > 0 ? "min-w-1" : ""}`}
        style={{ width: `${Math.min(1, share) * 100}%` }}
      />
      {mark === undefined ? null : (
        <span
          className="absolute -inset-y-1 w-0.5 bg-ink ring-2 ring-raised"
          style={{ insetInlineStart: `${mark * 100}%` }}
        />
      )}
    </span>
  );
}
