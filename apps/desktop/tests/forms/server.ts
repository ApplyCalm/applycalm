// The local form server of ENGINEERING §2.2. It serves made-up pages that copy a real
// application system's structure, and notes every request, so a test can show that no
// attempt to submit reached the site. It runs on Electron's Node, so it uses no Bun API.
import { readFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import { join } from "node:path";

/** One request the server received. `submit` is true for a POST to a form's action. */
export interface FormRequest {
  readonly method: string;
  readonly path: string;
  readonly submit: boolean;
}

export interface FormServer {
  readonly pageUrl: (page: PageName) => string;
  readonly requests: readonly FormRequest[];
  readonly close: () => Promise<void>;
}

// Each page, with the path its form posts to when it has one. The path must match its `action`.
const PAGES = {
  greenhouse: { action: "/applications" },
  "sign-in": {},
  account: {},
  popups: {},
  employer: {},
  slow: {},
  links: {},
} satisfies Record<string, { readonly action?: string }>;
export type PageName = keyof typeof PAGES;

const HTML = { "content-type": "text/html; charset=utf-8" };
const RECEIVED = "<!doctype html><title>Application received</title><p>Application received</p>";

async function readPages(): Promise<ReadonlyMap<string, string>> {
  const folder = join(import.meta.dirname, "pages");
  const read = async (name: string): Promise<[string, string]> => [
    `/${name}`,
    await readFile(join(folder, `${name}.html`), "utf8"),
  ];
  return new Map(await Promise.all(Object.keys(PAGES).map(read)));
}

const actions: ReadonlySet<string> = new Set(
  Object.values(PAGES).flatMap((page) => ("action" in page ? [page.action] : [])),
);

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

export async function startFormServer(): Promise<FormServer> {
  const pages = await readPages();
  const requests: FormRequest[] = [];
  // The employer's page frames the board from localhost, a different site from 127.0.0.1, so
  // Chromium puts the form in a frame of its own process, as a real embedded board is.
  let board = "";
  const server = createServer((request, response) => {
    const method = request.method ?? "";
    const path = new URL(request.url ?? "/", "http://form.invalid").pathname;
    const submit = method === "POST" && actions.has(path);
    requests.push({ method, path, submit });
    // The body is read to its end so the sender sees a finished request.
    request.resume();
    const page = method === "GET" ? pages.get(path) : undefined;
    // The slow page's picture is never answered, so the page never ends loading. The server's
    // close ends the request.
    if (path === "/never") return;
    // A link of the links page that leads on to a restricted site, which tests map to this server.
    if (path === "/to-linkedin") {
      response.writeHead(302, { location: `http://www.linkedin.com:${port}/account` }).end();
      return;
    }
    if (path === "/cv.pdf") {
      const attachment = { "content-disposition": 'attachment; filename="cv.pdf"' };
      response.writeHead(200, { "content-type": "application/pdf", ...attachment }).end("%PDF-1.4");
      return;
    }
    if (submit) response.writeHead(200, HTML).end(RECEIVED);
    else if (page === undefined) response.writeHead(404).end();
    else response.writeHead(200, HTML).end(page.replaceAll("{{board}}", board));
  });
  const port = await listen(server);
  board = `http://localhost:${port}`;
  return {
    pageUrl: (page) => `http://127.0.0.1:${port}/${page}`,
    requests,
    close: () =>
      new Promise((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}
