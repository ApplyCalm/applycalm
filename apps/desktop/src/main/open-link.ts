// Hands a link to the person's browser or clipboard, and answers whether that worked.
import { clipboard, shell } from "electron";

// A failure to open or copy says only that, since its words may hold the link.
export const opened = (link: string): Promise<boolean> =>
  shell.openExternal(link).then(
    () => true,
    () => false,
  );
export const copied = (link: string): Promise<boolean> =>
  clipboard.writeText(link).then(
    () => true,
    () => false,
  );
