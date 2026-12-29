// Made-up feeds on a real local server that stands for every system, for the tests of the job scout.
// Made-up data only (AGENTS.md, rule 8).
import { createServer, type IncomingHttpHeaders, type Server } from "node:http";
import { after } from "node:test";
import { allowLocalSite } from "./local-sites.ts";

interface Answer {
  readonly status?: number;
  readonly body?: string;
  readonly location?: string;
}
/** Each path's answer, which a test changes as jobs come, and every request heard. */
export const answers = new Map<string, Answer>();
export const heard: { readonly path: string; readonly headers: IncomingHttpHeaders }[] = [];
export const open = { now: 0, most: 0 };

function listen(server: Server): Promise<number> {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (address === null || typeof address === "string") reject(new Error("No port"));
      else resolve(address.port);
    });
  });
}
const server = createServer((request, response) => {
  const path = request.url ?? "/";
  heard.push({ path, headers: request.headers });
  open.now += 1;
  open.most = Math.max(open.most, open.now);
  response.on("close", () => {
    open.now -= 1;
  });
  const { status = 200, body = "", location } = answers.get(path) ?? { status: 404 };
  response.writeHead(status, location === undefined ? {} : { location }).end(body);
});
export const standIn = `http://127.0.0.1:${String(await listen(server))}`;
allowLocalSite(standIn);
after(() => {
  server.closeAllConnections();
  server.close();
});

export const feedOf = (board: string) => `/boards-api.greenhouse.io/v1/boards/${board}/jobs`;
export const listOf = (board: string) => `https://boards.greenhouse.io/${board}`;
export const timesAsked = (board: string) =>
  heard.filter(({ path }) => path === feedOf(board)).length;

/** Makes the feed of `board` hold one job for each title, whose number is its place in the row. */
export function posts(board: string, titles: readonly string[]): void {
  const jobs = titles.map((title, at) => ({
    id: at + 1,
    internal_job_id: at + 1,
    title,
    location: { name: "Leeds" },
    absolute_url: `https://boards.greenhouse.io/${board}/jobs/${String(at + 1)}`,
  }));
  answers.set(feedOf(board), { body: JSON.stringify({ jobs, meta: { total: jobs.length } }) });
}
