// The PDF that Approve CV would send, page by page as pictures for a phone, which has nothing that
// shows a PDF (ARCHITECTURE §8). It is made as the approval makes it, from the same revision.
import { needsWordCopy } from "@applycalm/core/approved-files";
import { canWait } from "@applycalm/core/attention";
import type { CvPage, CvPageAsked } from "@applycalm/core/phone-link/job";
import { waitingTailoring } from "@applycalm/core/tailor";
import type { FontFile, PrintableCv } from "@applycalm/resume-engine/print";
import type { DrawnPage } from "../shared/pdf-page.ts";
import { type Asker, checkStill, Refused } from "./asker.ts";
import { toApprove, withOwnFile } from "./cv-approval.ts";
import { refusalOf, type TailoredFiles } from "./cv-approve.ts";
import type { PageAsked } from "./pdf-page.ts";

/** What makes a picture of a page: the print of the CV, and the drawing of a PDF. */
export interface Makes {
  readonly print: (cv: PrintableCv, fonts: readonly FontFile[]) => Promise<Uint8Array>;
  readonly draw: (asked: PageAsked) => Promise<DrawnPage | "noPage" | "unreadable">;
}

/** Every line of the CV, in the order it prints. */
const linesOf = ({ sections, ...cv }: PrintableCv): string[] => [
  cv.name,
  cv.title,
  ...cv.contact,
  cv.summary,
  ...sections.flatMap(({ heading, entries }) => [
    heading,
    ...entries.flatMap(({ title, org, dates, bullets }) => [title, org, dates, ...bullets]),
  ]),
  ...(cv.skills.length === 0 ? [] : [cv.skillsHeading, ...cv.skills]),
];

/**
 * The words of a drawn page for a screen reader. PDF.js misreads the letters of some languages in
 * most PDFs. Those of a print that takes one page are the CV's own lines, and any others are none.
 */
export function wordsOn({ pages, text }: DrawnPage, printed: PrintableCv, own: boolean): string {
  if (!needsWordCopy(printed.language)) return text;
  return pages === 1 && !own ? linesOf(printed).filter(Boolean).join("\n") : "";
}

/** The PDF that `asked` would send, and the CV as ApplyCalm prints it. None for a Word file. */
async function pdfOf(files: TailoredFiles, asked: CvPageAsked, print: Makes["print"]) {
  const { application, kept, revision, own } = asked;
  const reviewed = await files.workspace(
    toApprove(Number(application), kept, files.messages, revision),
  );
  const { printed } = reviewed;
  if (!own) return { printed, pdf: await print(printed, await files.faces()) };
  const approval = await withOwnFile(files, reviewed);
  return { printed, pdf: reviewed.original?.kind === "pdf" ? approval.own?.bytes : undefined };
}

/** Whether the approval still waits, which one on the computer can end while a page is drawn. */
const stillWaits = async ({ workspace }: TailoredFiles, application: number) =>
  (await workspace(canWait(application))) &&
  (await workspace(waitingTailoring(application))) !== undefined;

/** Page `asked.page` of the PDF that approving the card as `asked` says would send. */
export async function cvPage(
  files: TailoredFiles & { readonly drawing: string },
  asked: CvPageAsked,
  { print, draw }: Makes,
  asker: Asker,
): Promise<CvPage> {
  if (!(await stillWaits(files, Number(asked.application)))) return "notWaiting";
  try {
    const { printed, pdf } = await pdfOf(files, asked, print);
    if (pdf === undefined) return "noPicture";
    const drawn = await draw({ files: files.drawing, pdf, page: asked.page });
    if (!(await stillWaits(files, Number(asked.application)))) return "notWaiting";
    // The person can remove the phone that asked while the page is drawn.
    checkStill(asker);
    if (drawn === "unreadable") return "noPicture";
    if (drawn === "noPage") throw new Refused("The PDF has no such page.");
    return { ...drawn, text: wordsOn(drawn, printed, asked.own) };
  } catch (error) {
    return refusalOf(error);
  }
}
