// The local form server of ENGINEERING §2.2. It serves made-up pages that copy a real
// application system's structure, and notes every request, so a test can show that no
// attempt to submit reached the site. It runs on Electron's Node, so it uses no Bun API.
import { readFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { join } from "node:path";
import { answerSent } from "./sent-answers.ts";
import { socketWords } from "./socket-words.ts";
import { type TypedWords, typedWords } from "./typed-words.ts";
import { type WorldPage, worldAnswers } from "./world.ts";

/** One request the server received. `submit` is true for a POST to a form's action. */
export interface FormRequest {
  readonly method: string;
  readonly path: string;
  readonly submit: boolean;
  /** The user agent that asked, the tab's or the posting watch's. */
  readonly agent: string;
  /** Whether a cookie came with the request, as a signed-in tab sends one. */
  readonly cookie: boolean;
  /**
   * The request's `sec-ch-ua`, `sec-ch-ua-mobile` and `sec-ch-ua-platform` headers, in that
   * order, each "" when it had none.
   */
  readonly hints: readonly string[];
}

export interface FormServer {
  readonly pageUrl: (page: PageName | `world/${WorldPage}`) => string;
  readonly requests: readonly FormRequest[];
  /** The words of each request to /typed, from before its answer on. */
  readonly typed: TypedWords["typed"];
  /** The first message of each socket a page opened at /talks. */
  readonly said: readonly string[];
  /** Makes the page at `address`, its query too, answer 410 from now on, as a closed posting. */
  readonly closePosting: (address: string) => void;
  /** Gives when a page asked for /held.bin, whose answer waits for `letHeldGo`. */
  readonly heldAsked: Promise<void>;
  /** Starts the held /held.bin as a file it never ends, and gives when its connection closed. */
  readonly letHeldGo: () => Promise<void>;
  readonly close: () => Promise<void>;
}

// Each page, with the path its form posts to when it has one. The path must match its `action`.
const PAGES = {
  greenhouse: { action: "/applications" },
  "greenhouse-custom": { action: "/applications" },
  lever: { action: "/applications" },
  ashby: { action: "/applications" },
  "sign-in": {},
  account: {},
  recorded: {},
  popups: {},
  employer: {},
  "employer-inside": {},
  "employer-quiet": {},
  "employer-leaves": {},
  "employer-gone": {},
  "employer-gone-fast": {},
  "employer-sends-on": {},
  "employer-bounces": {},
  "employer-bounces-inside": {},
  "employer-bounces-late": {},
  "employer-bounces-gone": {},
  "employer-hops": {},
  "employer-proxied": {},
  "employer-nested": {},
  "board-frames": {},
  "board-posting": { action: "/applications" },
  portal: { action: "/applications" },
  slow: {},
  links: {},
  "footer-link": { action: "/applications" },
  based: {},
  "late-form": {},
  "never-form": {},
  "blank-frames": {},
  openings: {},
  "jobs-en": {},
  "jobs-ar": {},
  "jobs-drawn": {},
  "mail-us": {},
  "who-asks": {},
  "told-scheme": {},
  "find-words": {},
  consent: {},
  "new-window": { action: "/applications" },
  "choice-posts": { action: "/applications" },
  "choice-posts-here": { action: "/applications" },
  "choice-posts-later": { action: "/applications" },
  "choice-posts-popup": {},
  "sends-helper": {},
  "object-posts": {},
  "wheel-posts": { action: "/applications" },
  "drawn-list": { action: "/applications" },
  "slow-lists": {},
  settles: {},
  labelled: { action: "/applications" },
  "labelled-inside": {},
  "labelled-cases": {},
  "list-captions": {},
  covered: { action: "/applications" },
  "code-fields": {},
  "file-covers": { action: "/applications" },
  "file-sends": { action: "/applications" },
  "file-sends-inside": {},
  "typed-sends": { action: "/applications" },
  "covered-inside": {},
  "any-lists": { action: "/applications" },
  "field-guard": { action: "/applications" },
  "field-words": { action: "/applications" },
  "id-parts": { action: "/applications" },
  takes: { action: "/applications" },
  "asked-steps": { action: "/applications" },
  "asked-frames": { action: "/applications" },
  "button-lists": { action: "/applications" },
  "kept-focus": { action: "/applications" },
  picks: { action: "/applications" },
  "pick-ends": { action: "/applications" },
  "pick-xml": { action: "/applications", xml: true },
  boxes: { action: "/applications" },
  "box-values": {},
  "own-form": { action: "/applications" },
  steps: { action: "/applications" },
  "job-list": { action: "/applications" },
  holds: { action: "/applications" },
  "hold-gaps": { action: "/applications" },
  languages: { action: "/applications" },
  "language-steps": { action: "/applications" },
  "person-fields": { action: "/applications" },
  "person-fields-frame": {},
  "odd-fields": { action: "/applications" },
  "odd-sources": { action: "/applications" },
  "odd-style": { action: "/applications" },
  "person-sends": { action: "/applications" },
  "option-values": { action: "/applications" },
  "person-marks": { action: "/applications" },
  "person-values": { action: "/applications" },
  "person-values-kept": { action: "/applications" },
  "person-values-xml": { action: "/applications", xml: true },
  "frame-sites": {},
  "frame-sites-inside": {},
  "frame-forms": { action: "/applications" },
  "point-at": { action: "/applications" },
  "point-at-inside": {},
  "point-mixed": { action: "/applications" },
  "point-names": { action: "/applications" },
  "point-row": { action: "/applications" },
  "repeated-fields": { action: "/applications" },
  "stops-nothing": { action: "/applications" },
  "choice-posts-unanswered": { action: "/unanswered" },
  "choice-posts-never": { action: "/never" },
  "crash-posts": { action: "/applications" },
  "phone-lists": {},
  "phone-apply": { action: "/applications" },
  "phone-framed": {},
  "phone-focus": {},
} satisfies Record<string, { readonly action?: string; readonly xml?: true }>;
export type PageName = keyof typeof PAGES;

const HTML = { "content-type": "text/html; charset=utf-8" };
// A page served as XHTML, whose elements' names a script reads in lower case.
const XHTML = { "content-type": "application/xhtml+xml; charset=utf-8" };
const xmlPaths: ReadonlySet<string> = new Set(
  Object.entries(PAGES).flatMap(([name, page]) => ("xml" in page ? [`/${name}`] : [])),
);
// A page still being parsed when the tab moves on: it says when its document is parsed, which
// happens only once the next page is asked for.
const PARSING = `<!doctype html><title>Still parsing</title>
<script>addEventListener("DOMContentLoaded", () => navigator.sendBeacon("/parsed"))</script><p>`;
const AFTER_PARSING = "<!doctype html><title>After parsing</title><p>The next page</p>";
// The shared worker of the who-asks page says what it says it is, then tells its page that it
// has. A shared worker takes the app-wide user agent, where a page takes its session's.
const WHO_ASKS_WORKER = `onconnect = ({ ports }) =>
  fetch("/said/worker/" + encodeURIComponent(navigator.userAgent))
    .then(() => ports[0].postMessage("asked"));`;
// The service worker of the steps page sends what the page asks it to, as an app that works offline
// does, so the request is of no page.
const STEPS_WORKER = `addEventListener("activate", (event) => event.waitUntil(clients.claim()));
addEventListener("fetch", (event) => {
  if (event.request.url.endsWith("?by=worker")) event.respondWith(fetch(event.request));
});`;
const RECEIVED = "<!doctype html><title>Application received</title><p>Application received</p>";

async function readPages(): Promise<ReadonlyMap<string, string>> {
  const folder = join(import.meta.dirname, "pages");
  const read = async (name: string): Promise<[string, string]> => [
    `/${name}`,
    await readFile(join(folder, `${name}.${xmlPaths.has(`/${name}`) ? "xhtml" : "html"}`), "utf8"),
  ];
  return new Map(await Promise.all(Object.keys(PAGES).map(read)));
}

const actions: ReadonlySet<string> = new Set(
  Object.values(PAGES).flatMap((page) => ("action" in page ? [page.action] : [])),
);

/** What the server notes of `request` for `path`. */
function noted(request: IncomingMessage, path: string): FormRequest {
  const method = request.method ?? "";
  return {
    method,
    path,
    submit: method === "POST" && actions.has(path),
    agent: request.headers["user-agent"] ?? "",
    cookie: request.headers.cookie !== undefined,
    hints: ["sec-ch-ua", "sec-ch-ua-mobile", "sec-ch-ua-platform"].map((name) =>
      [request.headers[name]].flat().join(", "),
    ),
  };
}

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

/** A chain of redirects: how many are left, then the page it ends at, the form when it names none. */
const CHAIN = /^\/redirects\/(\d+)(\/[\w-]+)?$/;

/** Where a chain under /redirects/N sends a load on: to /redirects/N-1, and from 1 to its end. */
function nextHop(path: string): string | undefined {
  const [, left, end = "/greenhouse"] = CHAIN.exec(path) ?? [];
  if (left === undefined) return undefined;
  return Number(left) > 1
    ? `/redirects/${Number(left) - 1}${end === "/greenhouse" ? "" : end}`
    : end;
}

// Longer than an act waits for what its page asks.
const LONG_MS = 3500;

/** Answers a path whose answer is the same each time, and gives whether `path` is one. */
function answerAlike(path: string, response: ServerResponse, port: number): boolean {
  const hop = nextHop(path);
  // The slow page's picture and the never page's form are never answered, so the page never ends
  // loading. The server's close ends the request.
  if (path === "/never") return true;
  // A form sent here waits for ever too, and is not counted among the forms a site had.
  if (path === "/silent") return true;
  // Answers later than an act waits for what its page asks.
  if (path === "/late") {
    setTimeout(() => response.writeHead(204).end(), LONG_MS);
    return true;
  }
  // Leaves the page as it is, and while that page still loads, the tab sends no event.
  if (path === "/no-content" || path.startsWith("/said/")) response.writeHead(204).end();
  else if (path === "/who-asks-worker.js")
    response.writeHead(200, { "content-type": "text/javascript" }).end(WHO_ASKS_WORKER);
  else if (path === "/steps-worker.js")
    response.writeHead(200, { "content-type": "text/javascript" }).end(STEPS_WORKER);
  // A link of the links page that leads on to LinkedIn, which tests map to this server.
  else if (path === "/to-linkedin")
    response.writeHead(302, { location: `http://www.linkedin.com:${port}/account` }).end();
  // A link that leads on to a host of the person's own network, which tests map to this server.
  else if (path === "/to-intranet")
    response.writeHead(302, { location: `http://intranet.example:${port}/greenhouse` }).end();
  // A link that leads on to a host no lookup finds, as a dead link does.
  else if (path === "/to-gone")
    response.writeHead(302, { location: `http://gone.example:${port}/jobs/12` }).end();
  // And one on a name Chromium opens only by https, as it does every .dev name, before any lookup.
  else if (path === "/to-gone-dev")
    response.writeHead(302, { location: `http://gone.dev:${port}/jobs/12` }).end();
  // One that leads on to a host no lookup finds, whose page a proxy the tests set opens: the form,
  // or the path after it. And one that leads on to the employer's own site, by its address.
  else if (path === "/to-proxied" || path.startsWith("/to-proxied/")) {
    const rest = path.replace("/to-proxied", "") || "/greenhouse";
    response.writeHead(302, { location: `http://proxied.example:${port}${rest}` }).end();
  } else if (path.startsWith("/to-employer/"))
    response.writeHead(302, { location: `http://127.0.0.1:${port}${path.slice(12)}` }).end();
  // One that leads on to a page there that never ends loading.
  else if (path === "/to-intranet-news")
    response.writeHead(302, { location: `http://intranet.example:${port}/slow` }).end();
  // A site behind a proxy that sends the tab on to the same address by https, where no lookup finds it.
  else if (path === "/https-only")
    response.writeHead(302, { location: `https://proxied.example:${port}${path}` }).end();
  // A chain of redirects within the site, as many as its number, that ends at the page it names.
  else if (hop !== undefined) response.writeHead(302, { location: hop }).end();
  // A link that leads on to an address of a scheme the tab does not open.
  else if (path === "/to-mail")
    response.writeHead(302, { location: "mailto:jobs@orchard-lane.example" }).end();
  // A form's site that moves it on, which Chromium sends again, body and all, to the new address.
  else if (path === "/moves") response.writeHead(307, { location: "/moved-unanswered" }).end();
  else if (path === "/moves-on") response.writeHead(307, { location: "/applications" }).end();
  // A made-up board's sign-in, which keeps no word of what was typed and sends the tab back.
  else if (path === "/board-sign-in") {
    const cookie = "session=made-up-session; max-age=3600; path=/";
    response.writeHead(303, { location: "/board-posting", "set-cookie": cookie }).end();
  }
  // A page that sends the load back to itself until Chromium gives up.
  else if (path === "/loops") response.writeHead(302, { location: "/loops" }).end();
  // A form's site that moves it on within itself, then to another site where nothing listens.
  else if (path === "/moves-within") response.writeHead(307, { location: "/moves-nowhere" }).end();
  // A form's site that moves it on to localhost, another site, which takes it.
  else if (path === "/moves-off")
    response.writeHead(307, { location: `http://localhost:${port}/moved-off` }).end();
  else if (path === "/moved-off") response.writeHead(200, HTML).end(RECEIVED);
  else if (path === "/large.bin") sendLarge(response);
  // A file whose connection breaks off halfway, which no newer request can take up again.
  else if (path === "/broken.bin") {
    const attachment = { "content-disposition": 'attachment; filename="broken.bin"' };
    response.writeHead(200, { "content-length": "2000000", ...attachment });
    response.write(Buffer.alloc(1_000_000), () => response.destroy());
  } else if (path === "/cv.pdf") {
    const attachment = { "content-disposition": 'attachment; filename="cv.pdf"' };
    response.writeHead(200, { "content-type": "application/pdf", ...attachment }).end("%PDF-1.4");
  } else return false;
  return true;
}

// More than the 100 MB a download may have (ARCHITECTURE §4.5).
const LARGE_MEGABYTES = 101;

/**
 * Sends a file larger than a download may be, of no declared length, and then holds the answer
 * open, so only the tab's stop at the limit ends the download.
 */
function sendLarge(response: ServerResponse): void {
  const chunk = Buffer.alloc(1_000_000);
  const attachment = { "content-disposition": 'attachment; filename="large.bin"' };
  response.writeHead(200, { "content-type": "application/octet-stream", ...attachment });
  let sent = 0;
  const more = (): void => {
    while (sent < LARGE_MEGABYTES && !response.destroyed) {
      sent += 1;
      if (!response.write(chunk)) {
        response.once("drain", more);
        return;
      }
    }
  };
  more();
}

/** A download whose answer waits for the test, which then starts a file it never ends. */
function heldDownload() {
  const asked = Promise.withResolvers<ServerResponse>();
  return {
    /** Holds `response` when `path` is /held.bin, and gives whether it is. */
    answers: (path: string, response: ServerResponse): boolean => {
      if (path === "/held.bin") asked.resolve(response);
      return path === "/held.bin";
    },
    heldAsked: asked.promise.then(() => undefined),
    letHeldGo: async () => {
      const answer = await asked.promise;
      const closed = new Promise<void>((resolve) => answer.once("close", () => resolve()));
      const attachment = { "content-disposition": 'attachment; filename="held.bin"' };
      answer.writeHead(200, { "content-type": "application/octet-stream", ...attachment });
      answer.write(Buffer.alloc(1000));
      await closed;
    },
  };
}

/**
 * Answers a form sent to /unanswered or /moved-unanswered, once its body has come, with bytes that
 * are not HTTP, which Chromium refuses without asking again, so the tab hears no answer. Gives
 * whether `path` is one.
 */
function answerNothing(path: string, request: IncomingMessage): boolean {
  if (path !== "/unanswered" && path !== "/moved-unanswered") return false;
  request.once("end", () => request.socket.end("No answer\r\n\r\n"));
  return true;
}

/** An address of this computer where nothing listens, so a form sent there never leaves it. */
async function refusingAddress(): Promise<string> {
  const spare = createServer();
  const port = await listen(spare);
  await new Promise<void>((resolve) => spare.close(() => resolve()));
  return `http://127.0.0.1:${port}/applications`;
}

/**
 * A server that, at its first form, stops listening and moves the form on with a 307 within its
 * own site, which then refuses the form that site had.
 */
async function movesThenGone(): Promise<{ readonly address: string; readonly server: Server }> {
  const gone = createServer((request, response) => {
    gone.close();
    request.resume();
    request.once("end", () => {
      response.writeHead(307, { location: "/gone", connection: "close" }).end();
    });
  });
  const port = await listen(gone);
  return { address: `http://127.0.0.1:${port}/moves`, server: gone };
}

/** Moves a form sent to /moves-nowhere on with a 307 to `nowhere`, where nothing listens. */
function answerMovesNowhere(path: string, response: ServerResponse, nowhere: string): boolean {
  if (path !== "/moves-nowhere") return false;
  response.writeHead(307, { location: nowhere }).end();
  return true;
}

/** How long a page under /late/ waits before it answers, as a slow embedded board does. */
const LATE_MS = 300;

/** Answers a page under /late/ a moment late, and gives whether `path` is one. */
function answerLate(path: string, response: ServerResponse, pages: ReadonlyMap<string, string>) {
  const page = path.startsWith("/late/") ? pages.get(path.slice("/late".length)) : undefined;
  if (page === undefined) return false;
  setTimeout(() => response.writeHead(200, HTML).end(page), LATE_MS);
  return true;
}

/** `page` with each `{{name}}` in it replaced by that name's address in `places`. */
function filled(page: string, places: Readonly<Record<string, string>>): string {
  return Object.entries(places).reduce(
    (text, [name, address]) => text.replaceAll(`{{${name}}}`, address),
    page,
  );
}

/**
 * The sites of every server the tests started for a tab, each a scheme, a host and a port, which
 * an app they start then opens and reads as the public web (ARCHITECTURE §4.4).
 */
export const startedSites: string[] = [];

/** The made-up sites the pages name, which tests map to the server at `port` or reach through it. */
const sitesAt = (port: number) => ({
  // The employer's page frames the board from localhost, a different site from 127.0.0.1, so
  // Chromium puts the form in a frame of its own process, as a real embedded board is.
  board: `http://localhost:${port}`,
  employer: `http://127.0.0.1:${port}`,
  inside: `http://intranet.example:${port}`,
  // A host no name lookup finds, which a test reaches through this server as its proxy.
  proxied: `http://proxied.example:${port}`,
});

/** Closes `server` with its connections, and `gone` when no form made it stop listening yet. */
const closedAll = (server: Server, gone: Server) =>
  new Promise<void>((resolve) => {
    if (gone.listening) gone.close();
    gone.closeAllConnections();
    server.closeAllConnections();
    server.close(() => resolve());
  });

export async function startFormServer(): Promise<FormServer> {
  const pages = await readPages();
  const answerWorld = await worldAnswers();
  const requests: FormRequest[] = [];
  const { typed, answerTyped } = typedWords();
  const parsed: { parsing?: ServerResponse; next?: ServerResponse } = {};
  const closed = new Set<string>();
  const gone = await movesThenGone();
  const held = heldDownload();
  // Each place gets its address once the servers listen, before any page is asked for.
  const places = { ...sitesAt(0), nowhere: "", advert: "", gone: gone.address };
  const server = createServer((request, response) => {
    const { pathname: path, search } = new URL(request.url ?? "/", "http://form.invalid");
    const { method, submit } = noted(request, path);
    requests.push(noted(request, path));
    // The body is read to its end so the sender sees a finished request.
    if (answerTyped(path, request, response)) return;
    request.resume();
    const page = method === "GET" ? pages.get(path) : undefined;
    if (answerAlike(path, response, port) || answerLate(path, response, pages)) return;
    if (answerNothing(path, request) || answerMovesNowhere(path, response, places.nowhere)) return;
    if (held.answers(path, response) || answerSent(path, response)) return;
    if (answerWorld(path + search, response)) return;
    // The old page ends once the next one is asked for, and the next one is answered only once
    // the old page is parsed, so the old page's events come while the next page loads.
    if (path === "/parsing") {
      parsed.parsing = response.writeHead(200, HTML);
      parsed.parsing.write(PARSING);
      return;
    }
    if (path === "/after-parsing") {
      parsed.next = response;
      parsed.parsing?.end("</p>");
      return;
    }
    if (path === "/parsed") {
      response.writeHead(204).end();
      parsed.next?.writeHead(200, HTML).end(AFTER_PARSING);
      return;
    }
    if (closed.has(path + search)) response.writeHead(410).end();
    else if (submit) response.writeHead(200, HTML).end(RECEIVED);
    else if (page === undefined) response.writeHead(404).end();
    else response.writeHead(200, xmlPaths.has(path) ? XHTML : HTML).end(filled(page, places));
  });
  const port = await listen(server);
  Object.assign(places, sitesAt(port));
  startedSites.push(`http://127.0.0.1:${port}`, places.board);
  // Found once every server listens, so none of them is given the port it frees.
  places.nowhere = await refusingAddress();
  places.advert = `http://adverts.example:${new URL(places.nowhere).port}`;
  return {
    pageUrl: (page) => `http://127.0.0.1:${port}/${page}`,
    requests,
    typed,
    said: socketWords(server),
    closePosting: (address) => {
      const posting = new URL(address);
      closed.add(posting.pathname + posting.search);
    },
    heldAsked: held.heldAsked,
    letHeldGo: held.letHeldGo,
    close: () => closedAll(server, gone.server),
  };
}
