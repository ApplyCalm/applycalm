// Where the caret stands among the lines the page draws, which a text field does not tell.

/** A character with no width that breaks no word, so the mark for the caret moves nothing. */
const JOINER = String.fromCodePoint(0x20_60);

/** A copy of the field with `marks` in its text, each a mark's height from the copy's top. */
function heightsOf(field: HTMLTextAreaElement, marks: readonly number[]): readonly number[] {
  const copy = document.createElement("div");
  copy.className = `${field.className} pointer-events-none invisible fixed wrap-break-word whitespace-pre-wrap`;
  copy.dir = field.dir;
  copy.style.inlineSize = `${field.clientWidth}px`;
  let from = 0;
  const drawn = marks.map((at) => {
    const mark = document.createElement("span");
    mark.textContent = JOINER;
    copy.append(field.value.slice(from, at), mark);
    from = at;
    return mark;
  });
  copy.append(field.value.slice(from));
  field.after(copy);
  const heights = drawn.map((mark) => mark.offsetTop);
  copy.remove();
  return heights;
}

/** Whether the caret, with nothing selected, stands on the first line the field draws, or its last. */
export function caretOnLine(field: HTMLTextAreaElement, line: "first" | "last"): boolean {
  const { selectionStart: caret, selectionEnd, value } = field;
  if (caret !== selectionEnd) return false;
  const edge = line === "first" ? 0 : value.length;
  if (caret === edge) return true;
  const [one, other] = heightsOf(field, [Math.min(caret, edge), Math.max(caret, edge)]);
  return one === other;
}
