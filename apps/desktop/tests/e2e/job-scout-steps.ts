// What the test of the job scout stands on: a local server for the three systems with made-up
// job lists, and employers followed two days ago, whose lists are due when the app starts.
import { mkdirSync } from "node:fs";
import { createServer, type IncomingMessage } from "node:http";
import { join } from "node:path";
import { addApplication } from "@applycalm/core/applications";
import { type Employer, followEmployer, keepJobs } from "@applycalm/core/followed-employers";
import { storageLayer } from "@applycalm/core/storage";
import { Effect, Layer } from "effect";
import { TestClock } from "effect/testing";
import { startedSites } from "../forms/server.ts";
import { atTestEnd } from "./at-test-end.ts";

const DAY = 24 * 60 * 60 * 1000;

const PLANTERS = [
  "Garden Planner",
  "Orchard Keeper",
  "Seed Librarian",
  "Greenhouse Technician",
  "Irrigation Engineer",
  "Soil Scientist",
  "Tree Surveyor",
  "Nursery Manager",
  "Plant Buyer",
  "Park Ranger",
  "Head Gardener",
  "Rose Breeder",
  "مهندس حدائق",
];

const greenhouse = (board: string, titles: readonly string[]) => ({
  jobs: titles.map((title, at) => ({
    id: 4001 + at,
    internal_job_id: 9001 + at,
    title,
    location: { name: at % 3 === 0 ? "Leeds" : "Remote" },
    absolute_url: `https://boards.greenhouse.io/${board}/jobs/${String(4001 + at)}`,
  })),
});

const leverJob = (id: string, text: string, location: string) => ({
  id,
  text,
  categories: { location },
  hostedUrl: `https://jobs.lever.co/kestrel-maps/${id}`,
});

/** Each feed by its path on the stand-in, where a system's host is the first folder. */
const FEEDS: Readonly<Record<string, unknown>> = {
  "/boards-api.greenhouse.io/v1/boards/orchardlane/jobs": greenhouse("orchardlane", PLANTERS),
  "/boards-api.greenhouse.io/v1/boards/harbour-tools/jobs": greenhouse("harbour-tools", [
    "Tool Maker",
  ]),
  "/api.lever.co/v0/postings/kestrel-maps?mode=json": [
    leverJob("k-1", "Map Editor", "Remote"),
    leverJob("k-2", "Frontend Engineer, Maps", "Remote, Europe"),
    leverJob("k-3", "Office Manager", "Vienna"),
  ],
  "/api.eu.lever.co/v0/postings/saltmarsh?mode=json": [],
};

export interface Heard {
  readonly path: string;
  readonly headers: IncomingMessage["headers"];
}

export interface Systems {
  readonly origin: string;
  /** Every request for a job list so far. */
  readonly lists: () => readonly Heard[];
  readonly close: () => void;
}

/** Stands for the systems. Ashby's refuses every list, and a job's page is a plain one. */
export async function standInSystems(): Promise<Systems> {
  const heard: Heard[] = [];
  const server = createServer((request, response) => {
    const path = request.url ?? "/";
    heard.push({ path, headers: request.headers });
    const feed = FEEDS[path];
    if (feed !== undefined) {
      response.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(feed));
      return;
    }
    if (path.startsWith("/api.ashbyhq.com/")) response.writeHead(403).end();
    else response.writeHead(200, { "content-type": "text/html" }).end("<h1>Garden Planner</h1>");
  });
  const close = () => {
    server.closeAllConnections();
    server.close();
  };
  atTestEnd(close);
  const origin = await new Promise<string>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (address === null || typeof address === "string") reject(new Error("No port"));
      else resolve(`http://127.0.0.1:${String(address.port)}`);
    });
  });
  startedSites.push(origin);
  return {
    origin,
    lists: () => heard.filter(({ path }) => /^\/(boards-)?api\./u.test(path)),
    close,
  };
}

const FOLLOWED: readonly Employer[] = [
  { system: "greenhouse", board: "orchardlane", name: "Orchard Lane", words: "" },
  { system: "lever", board: "kestrel-maps", name: "Kestrel Maps", words: "map, engineer" },
  { system: "ashby", board: "millpond", name: "Millpond", words: "" },
];

/** The application whose job is on a system, which the test follows from its record. */
export const SENT_ROLE = "Billing Analyst";

/** Follows three employers two days ago, and keeps one application the person sent. */
export async function followedBefore(userData: string, origin: string): Promise<void> {
  const workspace = join(userData, "workspace");
  mkdirSync(workspace);
  const seeding = Effect.gen(function* () {
    yield* TestClock.setTime(Date.now() - 2 * DAY);
    for (const employer of FOLLOWED) {
      const { id } = yield* followEmployer(employer);
      yield* keepJobs(id, []);
    }
    yield* addApplication({
      company: "Saltmarsh Books",
      roleTitle: SENT_ROLE,
      location: "Remote",
      sourceUrl: `${origin}/jobs.eu.lever.co/saltmarsh/s-1`,
      status: "applied",
    });
  });
  await Effect.runPromise(
    Effect.provide(seeding, Layer.merge(storageLayer(workspace), TestClock.layer())),
  );
}
