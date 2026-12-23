export interface Undo {
  /** What was done, such as "Archived,". */
  readonly text: string;
  /** The button's words, with the key that does the same. */
  readonly action: string;
  readonly onUndo: () => void;
}

/**
 * Offers to undo the last change beside the person's name, so it never moves or covers the list, as
 * T3 Code's SidebarThreadUndoNotice. Words that do not fit beside the button wrap to a line that is
 * cut off, so the button stays whole and the name keeps its room.
 */
export function UndoNotice({ undo }: { readonly undo: Undo }) {
  return (
    <div
      data-part="undo"
      className="flex h-6 min-w-min shrink-999 flex-row-reverse flex-wrap items-center gap-x-1 gap-y-2 overflow-hidden pe-1 text-meta whitespace-nowrap text-ink-muted transition-opacity duration-200 motion-reduce:transition-none starting:opacity-0"
    >
      <button
        type="button"
        onClick={undo.onUndo}
        className="flex h-6 items-center rounded-control px-1 font-medium text-ink outline-accent hover:bg-lit focus-visible:outline-2 focus-visible:-outline-offset-2"
      >
        {undo.action}
      </button>
      <span className="flex h-6 items-center">{undo.text}</span>
    </div>
  );
}
