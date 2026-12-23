// The field a draft's words are written in: the message box's, or a question card's. The form
// around it names its draft (`data-draft`), so a control that leaves can give the field the focus.
export const draftField = (key: string): HTMLElement | null =>
  document.querySelector<HTMLElement>(`[data-draft="${CSS.escape(key)}"] textarea`);
