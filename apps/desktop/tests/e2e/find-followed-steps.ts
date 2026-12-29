// What the test of followed employers in Find jobs stands on: a local server for two systems with
// public job lists and for a job board, all made up, and two employers followed two days ago, whose
// lists are due when the app starts (AGENTS.md, rule 8).
import { mkdirSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import { addCv } from "@applycalm/core/cvs";
import { followEmployer, keepJobs } from "@applycalm/core/followed-employers";
import { storageLayer } from "@applycalm/core/storage";
import { Effect, Layer } from "effect";
import { TestClock } from "effect/testing";
import { startedSites } from "../forms/server.ts";
import { atTestEnd } from "./at-test-end.ts";
import { type Language, SITE } from "./find-jobs-steps.ts";

const DAY = 24 * 60 * 60 * 1000;

export const WORDS = {
  en: {
    editor: { title: "Map Editor", place: "Berlin" },
    office: { title: "Office Manager", place: "Berlin" },
    planner: { title: "Garden Planner", place: "Remote" },
    keeper: { title: "Orchard Keeper", place: "Remote" },
    painter: { title: "Map Painter", place: "Berlin" },
    kestrel: "Kestrel Maps",
    orchard: "Orchard Lane",
    millpond: "Millpond",
    asks: "You need",
    needs: "Two years of React",
    german: { label: "German", quote: "German at B2 is required" },
  },
  ar: {
    editor: { title: "محرّرة خرائط", place: "القاهرة" },
    office: { title: "مديرة مكتب", place: "القاهرة" },
    planner: { title: "مخططة حدائق", place: "عن بُعد" },
    keeper: { title: "حارسة بستان", place: "عن بُعد" },
    painter: { title: "رسّامة خرائط", place: "القاهرة" },
    kestrel: "خرائط العاصفة",
    orchard: "بستان الحي",
    millpond: "طاحونة النيل",
    asks: "المطلوب",
    needs: "خبرة سنتين في React",
    german: { label: "الألمانية", quote: "يلزم إتقان الألمانية" },
  },
} as const;

const leverJob = (
  id: string,
  { title, place }: { readonly title: string; readonly place: string },
  more: object = {},
) => ({
  id,
  text: title,
  categories: { location: place },
  hostedUrl: `https://jobs.lever.co/kestrel-maps/${id}`,
  ...more,
});

/** Each public list by its path on the stand-in, where a system's host is the first folder. */
function feedsOf(language: Language): Readonly<Record<string, unknown>> {
  const { editor, office, planner, keeper, asks, needs, german } = WORDS[language];
  const garden = (id: number, { title, place }: typeof planner | typeof keeper) => ({
    id,
    internal_job_id: id + 5000,
    title,
    location: { name: place },
    absolute_url: `https://boards.greenhouse.io/orchardlane/jobs/${String(id)}`,
  });
  const lists = [{ text: asks, content: `<li>${needs}</li><li>${german.quote}</li>` }];
  return {
    "/api.lever.co/v0/postings/kestrel-maps?mode=json": [
      leverJob("k-1", editor, { lists }),
      leverJob("k-2", office),
    ],
    "/boards-api.greenhouse.io/v1/boards/orchardlane/jobs": {
      jobs: [garden(4001, planner), garden(4002, keeper)],
    },
  };
}

/** A job board with one job of a followed employer, and one whose employer can be followed. */
function boardOf(language: Language, systems: string): string {
  const { editor, painter, kestrel, millpond } = WORDS[language];
  const row = (to: string, { title, place }: typeof editor | typeof painter, company: string) =>
    `<li><a href="${to}">${title}</a><p>${company}</p><p>${place}</p></li>`;
  return `<!doctype html><html lang="${language}" dir="${language === "ar" ? "rtl" : "ltr"}">
    <meta charset="utf-8"><title>Map board</title><main><ul>
    ${row("/board/77", editor, kestrel)}
    ${row(`${systems}/jobs.ashbyhq.com/millpond/m-1`, painter, millpond)}
    </ul></main></html>`;
}

/** Stands for the systems and the board. A job's own page is a plain one. */
export async function standIn(language: Language) {
  const feeds = feedsOf(language);
  const lists: string[] = [];
  const server = createServer((request, response) => {
    const path = request.url ?? "/";
    if (/^\/(boards-)?api\./u.test(path)) lists.push(path);
    const feed = feeds[path];
    if (feed !== undefined)
      response.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(feed));
    else if (path.startsWith("/api.ashbyhq.com/"))
      response.writeHead(200, { "content-type": "application/json" }).end('{"jobs":[]}');
    else
      response
        .writeHead(200, { "content-type": "text/html" })
        .end(path === "/board" ? boardOf(language, origin) : "<h1>A job</h1>");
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
  // The board is another site than the systems, as the browser finds it by a name of its own.
  const board = origin.replace("127.0.0.1", SITE);
  startedSites.push(origin, board);
  return {
    origin,
    board: `${board}/board`,
    /** Every public list asked for so far. */
    lists,
    close,
  };
}

/**
 * Follows both employers two days ago, before they had a job, and adds a CV. The words of the second
 * one leave its other job out until a test takes them off.
 */
export async function followedBefore(userData: string, language: Language): Promise<void> {
  const { kestrel, orchard, planner } = WORDS[language];
  const workspace = join(userData, "workspace");
  mkdirSync(workspace);
  const seeding = Effect.gen(function* () {
    yield* TestClock.setTime(Date.now() - 2 * DAY);
    for (const employer of [
      { system: "lever", board: "kestrel-maps", name: kestrel, words: "" },
      { system: "greenhouse", board: "orchardlane", name: orchard, words: planner.title },
    ] as const)
      yield* keepJobs((yield* followEmployer(employer)).id, []);
    const blank = { language, title: "", summary: "", entryIds: [] };
    yield* addCv({ ...blank, name: "Maps", template: "clean-classic" });
  });
  await Effect.runPromise(
    Effect.provide(seeding, Layer.merge(storageLayer(workspace), TestClock.layer())),
  );
}
