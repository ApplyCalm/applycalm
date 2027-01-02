import { link } from "../../phone.ts";

/** Whether the computer makes a new CV from a file of this phone. One from before that doesn't. */
export const makesNew = (): boolean => link.carries("addNewCvFile");
