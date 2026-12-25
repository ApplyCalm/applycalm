/** A thin bar filled to `share`, from 0 to 1. The words beside it say the same. */
export function UsageBar({ share, mark }: { readonly share: number; readonly mark?: number }) {
  return (
    <span aria-hidden="true" className="relative block h-2 w-full rounded-full bg-sunken">
      <span
        className={`absolute inset-y-0 start-0 rounded-full bg-accent ${share > 0 ? "min-w-1" : ""}`}
        style={{ width: `${Math.min(1, share) * 100}%` }}
      />
      {mark === undefined ? null : (
        <span
          className="absolute -inset-y-1 w-0.5 bg-ink"
          style={{ insetInlineStart: `${mark * 100}%` }}
        />
      )}
    </span>
  );
}
