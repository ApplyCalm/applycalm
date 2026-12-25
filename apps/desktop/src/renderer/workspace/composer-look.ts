// The look of a box the person writes in, which the message box and the side chat's box share.
// Its edge and ground are named once each: of two colours for one property, the stylesheet's
// order picks, not the order written here.
export const BOX = "flex flex-col rounded-sheet border focus-within:border-accent";
export const BOX_AT_REST = "border-line-strong bg-raised";
export const BOX_UNDER_FILES = "border-accent bg-sunken";
// Two lines when empty, then a line for each line written, up to the height T3 Code's field takes.
export const FIELD =
  "field-sizing-content min-h-16 min-w-0 resize-none bg-transparent px-4 pt-3 pb-2 text-body outline-none placeholder:text-ink-muted";
export const FOOT = "flex items-center gap-2 px-2 pb-2";
// T3 Code's Stop is a filled square. An empty one reads as a checkbox.
export const FILLED = "[&_svg]:fill-current";
