// How a list finds what the person typed in its search.

const MARKS = /[\u0300-\u036f\u064b-\u065f\u0670]/g;

/** Letters without their case and marks, as people type them in a search. */
export const plain = (text: string) =>
  text.normalize("NFD").replace(MARKS, "").toLowerCase().trim();
