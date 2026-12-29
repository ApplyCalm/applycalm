// Gives a file to a button that takes one, as some pages make the file field, or show it, only once
// their button is pressed (ARCHITECTURE §4.4). The press is held as any press of a step's button is,
// no file dialog of the computer opens, and the guard judges the field the page opens before it gets
// the file. A change here is the owner's to read line by line (AGENTS.md, rule 28).
import type { WebContents } from "electron";
import type { ElementHandle, FileChooser } from "playwright-core";
import { stands } from "./agent-press.ts";
import { agentUses } from "./box-owner.ts";
import type { WaitState } from "./combobox-probe.ts";
import { controlOf } from "./control.ts";
import { typesRefusing } from "./file-types.ts";
import { type ActRefusal, type Element as Control, pressedByBrowser } from "./guard/act.ts";
import { fitsField, wantsAPhoto } from "./guard/files.ts";
import { heldChange, holdOnFile } from "./held-step.ts";
import type { TypesRefusal } from "./refusals.ts";
import { pressOver, pressStep } from "./step.ts";

type Working = Pick<WaitState, "ended" | "stillAtWork"> & { readonly page: WebContents };

interface Giving {
  readonly button: ElementHandle;
  /** What the guard read of the button. */
  readonly control: Control;
  /** The file's real path, in the application's folder. */
  readonly path: string;
  /** What the act answers when the guard keeps the file from the field it reads, or nothing. */
  readonly judge: (field: Control) => Promise<object | undefined>;
}

type Given = { readonly acted: true } | { readonly refused: ActRefusal } | TypesRefusal;

// How long the field may take to get the file.
const GIVE_MS = 5000;

const NONE: Given = { refused: "no_file_field" };

/**
 * What the guard reads of `field`, which the page opened for the button it read as `control`. No
 * person sees the field, so the names its page gave it, `own`, count among the words written for it.
 */
async function fieldOf(
  field: ElementHandle,
  { name, groups = [] }: Control,
  own: string,
): Promise<Control> {
  const read = await controlOf(field, { role: "button", name, groups: [...groups] });
  const { written = [] } = read;
  const all = written === "unread" ? written : [...written, own].filter((words) => words !== "");
  return { ...read, written: all, hidden: true, drawn: [name] };
}

/** The words `field` has of its own, and the types it takes. */
async function ownOf(field: ElementHandle) {
  const [accept, ...words] = await Promise.all(
    ["accept", "id", "name", "aria-label"].map((name) => field.getAttribute(name)),
  );
  // A page writes the words of such a name as one: "passport_number" and "profilePhoto".
  const own = words
    .map((one) => one ?? "")
    .join(" ")
    .replaceAll(/(?<=[a-z\d])(?=[A-Z])|[_-]+/g, " ");
  return { accept: accept ?? null, own };
}

/** Gives the file to the one field that `opened` names, when it is the button's own. */
async function giveTo(opened: readonly FileChooser[], giving: Giving, on: Working): Promise<Given> {
  const { button, control, path, judge } = giving;
  const [chooser, ...others] = opened;
  // Two fields may ask for two files, and nothing tells which one the button is for.
  if (chooser === undefined || others.length > 0 || stands(on.page)) return NONE;
  const field = chooser.element();
  const home = await button.ownerFrame();
  if (home === null || (await field.ownerFrame()) !== home) return NONE;
  const own = await ownOf(field);
  const read = await fieldOf(field, control, own.own);
  on.stillAtWork();
  const kept = await judge(read);
  if (kept !== undefined)
    return "refused" in kept && kept.refused === "sensitive_field"
      ? { refused: "sensitive_field" }
      : NONE;
  const written = Array.isArray(read.written) ? read.written : [];
  if (!fitsField(control.name, own) || wantsAPhoto(own.accept, [control.name, ...written], path))
    return NONE;
  // No read shows this field, so the agent hears here which types it takes.
  const takes = typesRefusing(own.accept, path);
  if (takes !== "") return { refused: "other_file_type", takes };
  // The field may stand in no document, so the page is read where the button stands.
  await heldChange(
    button,
    on,
    async () => {
      await field.setInputFiles(path, { timeout: GIVE_MS, signal: on.ended });
      agentUses(on.page);
    },
    holdOnFile,
  );
  return { acted: true };
}

/**
 * Presses the button of `giving` and gives the file to the field its page opens for it. The page may
 * go on sending for the press for a while, which waits for the person, so the file goes in only once
 * that is over: then only what carries the form waits, as with any file field.
 */
export async function fileByButton(giving: Giving, on: Working): Promise<Given> {
  const { button, control } = giving;
  const tab = (await button.ownerFrame())?.page();
  const opened: FileChooser[] = [];
  const hear = (chooser: FileChooser): void => void opened.push(chooser);
  // A page can open its field a while after the press, so this listens until the press is over.
  tab?.on("filechooser", hear);
  try {
    if (!(await pressStep(button, pressedByBrowser(control), on.page, on))) return NONE;
    await pressOver(on.page, on);
    // The wait ends without a look at who has the tab, and what follows reads the page.
    on.stillAtWork();
    return await giveTo(opened, giving, on);
  } finally {
    tab?.off("filechooser", hear);
    await Promise.all(opened.map((chooser) => chooser.element().dispose()));
  }
}
