// Prints what this computer makes of a job's words, for turkish.ts, which starts it as one set to
// Turkish. JavaScript's own fast path hides the difference in text of Latin letters alone.
import { addApplication, recordJob } from "../src/applications.ts";
import { storageLayer } from "../src/storage.ts";
import { normalize } from "../src/threads.ts";
import { inFolder, run } from "./folder.ts";

// Made-up data only (AGENTS.md, rule 8).
const ROLE = "API مهندس";

await inFolder(async (folder) => {
  const kept = { company: null, roleTitle: null, location: null, sourceUrl: null };
  const id = await run(storageLayer(folder), addApplication({ ...kept, status: "inbox" }));
  const job = { company: "INDIGO", role: ROLE, description: "A posting.", language: "ar" };
  const dir = await run(storageLayer(folder), recordJob(folder, id, job));
  console.log(JSON.stringify({ searched: normalize(ROLE), dir }));
});
