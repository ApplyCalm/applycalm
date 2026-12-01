import type { Application } from "../model.ts";
import { fernbrook } from "./fernbrook.ts";
import { kestrel } from "./kestrel.ts";
import { orchard } from "./orchard.ts";
import { saffron } from "./saffron.ts";
import { tallbird } from "./tallbird.ts";
import { waha } from "./waha.ts";

export { NOW, PERSON } from "./time.ts";

/** The applications in progress: Needs you first, newest first, then Ready, then In progress. */
export const WORKING_ON: readonly Application[] = [
  kestrel,
  saffron,
  tallbird,
  orchard,
  fernbrook,
  waha,
];

/** The application the Workspace opens on: the one that is ready to submit. */
export const FIRST_OPEN = fernbrook;
