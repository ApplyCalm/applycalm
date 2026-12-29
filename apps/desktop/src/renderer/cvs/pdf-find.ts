// Find in PDF, as T3 Code's pdfLayout.ts finds: a match ignores case, reads each run of spaces and
// line ends as one space, and drops a hyphen that ends a line between letters. NFKC also reads
// the printed forms of Arabic letters a PDF can hold as the letters a person types. The page is
// read in the order the CV import reads it (pdf-lines.ts).
import { type PdfPiece, type PdfTextItem, pdfReading } from "@applycalm/resume-engine/pdf-lines";
import { inTime } from "../pdf-time.ts";

// A typed straight quote finds a curly one. Final sigma folds to σ, as lowercasing a whole page
// turns a word-final Σ into ς but a lone run's into σ.
function fold(text: string): string {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/ς/g, "σ")
    .replace(/[‘-‛]/g, "'")
    .replace(/[“-‟]/g, '"');
}

/** The searched text of a page, and for each of its code units the item it came from. */
function findText(pieces: readonly PdfPiece[]) {
  const chars = pieces.flatMap((piece) =>
    Array.from(fold(piece.text), (char) => ({ char, item: piece.item })),
  );
  let text = "";
  const owner: number[] = [];
  for (let index = 0; index < chars.length; index++) {
    const { char, item } = chars[index] ?? { char: "", item: -1 };
    if (/\s/.test(char)) {
      if (text.endsWith(" ")) continue;
      text += " ";
      owner.push(item);
    } else if (
      char === "-" &&
      chars[index + 1]?.char === "\n" &&
      /\p{L}$/u.test(text) &&
      /^\p{L}/u.test(chars[index + 2]?.char ?? "")
    ) {
      index++;
    } else {
      text += char;
      for (let unit = 0; unit < char.length; unit++) owner.push(item);
    }
  }
  return { text, owner };
}

/** Which of a page's text items hold part of a match, as PDF.js may split a word across items. */
export function pdfFindHits(items: readonly PdfTextItem[], query: string): boolean[] {
  const { text, owner } = findText(pdfReading(items));
  const needle = fold(query).replace(/\s+/g, " ");
  const hits = items.map(() => false);
  if (!needle.trim()) return hits;
  for (let at = text.indexOf(needle); at !== -1; at = text.indexOf(needle, at + needle.length))
    for (let index = at; index < at + needle.length; index++) {
      const item = owner[index] ?? -1;
      if (item >= 0) hits[item] = true;
    }
  return hits;
}

interface Searched {
  readonly pages: number;
  readonly textOf: (page: number) => Promise<readonly PdfTextItem[]>;
  /** Whether anyone still waits for the answer. */
  readonly live: () => boolean;
}

/**
 * The pages, from 0, that hold `query`, or undefined once nobody waits for them. It fails when one
 * page takes too long, as PDF.js can read a damaged one without end.
 */
export async function pagesWith(
  query: string,
  { pages, textOf, live }: Searched,
): Promise<readonly number[] | undefined> {
  const found: number[] = [];
  for (let page = 0; page < pages; page++) {
    const items = await inTime(textOf(page));
    if (!live()) return undefined;
    if (pdfFindHits(items, query).includes(true)) found.push(page);
  }
  return found;
}
