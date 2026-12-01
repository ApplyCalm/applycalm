import type { Application, Listed } from "../model.ts";
import { brightwater } from "./brightwater.ts";
import { fernbrook } from "./fernbrook.ts";
import { kestrel } from "./kestrel.ts";
import { orchard } from "./orchard.ts";
import { OTHERS } from "./others.ts";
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

/** The applications whose posting closed before the person applied. Each settled and left Working on. */
export const SETTLED: readonly Application[] = [brightwater];

/** Every application of the Applications list: a working day's worth. */
export const APPLICATIONS: readonly Listed[] = [...WORKING_ON, ...SETTLED, ...OTHERS];
