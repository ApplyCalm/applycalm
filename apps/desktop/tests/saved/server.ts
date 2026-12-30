// Serves copies of public application forms from this computer, over https, for the scoring run of
// ENGINEERING §2.4. A resolver rule sends every host here, so a copy keeps its own address and
// nothing the run does reaches the site. The copies hold the employers' own words, so they stay
// out of the repository. Only a GET, and Ashby's read of a form's questions, which it asks by POST,
// is ever passed on, and only while the copies are being made.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { createServer } from "node:https";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Schema } from "effect";
import { askedOfAshby, type FormRead, formReadOf, isRead } from "./ashby-data.ts";
import { type AshbyServer, ashbyServer } from "./ashby-server.ts";
import { shapeAt } from "./shapes.ts";
import { standInFor, storedBy } from "./stand-ins.ts";

/** What the page sent that is not a GET, such as an application. None of it left this computer. */
export interface Sent {
  readonly method: string;
  readonly address: string;
  readonly body: string;
  /** When the server was asked. */
  readonly at: number;
}

export interface SavedServer {
  readonly port: number;
  /** The run's own certificate, for a caller that checks it. */
  readonly certificate: Buffer;
  readonly sent: readonly Sent[];
  /** What the page stored before its form was sent: a chosen file and, on Ashby, each answer. */
  readonly stored: readonly Sent[];
  /** The addresses asked for that no copy holds. */
  readonly missed: readonly string[];
  readonly close: () => Promise<void>;
}

interface SavedOptions {
  readonly folder: string;
  /** While the copies are made: the origin to fetch an address from, or nothing for one left out. */
  readonly from?: (address: URL) => string | undefined;
}

const CopyFront = Schema.Struct({
  address: Schema.String,
  status: Schema.Int,
  type: Schema.String,
  location: Schema.NullOr(Schema.String),
});
type Copy = typeof CopyFront.Type & { readonly body: Buffer };
const readFront = Schema.decodeUnknownSync(Schema.fromJsonString(CopyFront));

// jQuery adds the time to an address so that no cache answers for it.
const TIME_MARK = /[?&]_=\d{13}$/;

const placeOf = (folder: string, address: string) =>
  join(
    folder,
    createHash("sha256").update(address.replace(TIME_MARK, "")).digest("hex").slice(0, 32),
  );

/** The file that holds the body of the copy of `address`. */
export const copyPlace = (folder: string, address: string) => `${placeOf(folder, address)}.body`;

/** The copy kept of `address`, if any. */
export function readCopy(folder: string, address: string): Copy | undefined {
  const place = placeOf(folder, address);
  if (!existsSync(`${place}.json`)) return undefined;
  const front = readFront(readFileSync(`${place}.json`, "utf8"));
  return { ...front, body: readFileSync(`${place}.body`) };
}

/** Fetches `address` from `origin` once, as the browser that asks for it, and keeps the answer. */
export async function makeCopy(
  folder: string,
  address: string,
  { origin, headers = {} }: { origin: string; headers?: Readonly<Record<string, string>> },
): Promise<Copy> {
  const { pathname, search } = new URL(address);
  const place = `${origin}${pathname}${search}`;
  return keep(folder, address, await fetch(place, { headers, redirect: "manual" }));
}

// What the browser says of itself and of what it can take. A cookie is never passed on.
// Oracle gives an empty form to a page that leaves out the language it asks in.
const KEPT_OF_THE_PAGE = ["x-requested-with", "ora-irc-language"];
const PASSED = ["accept", "accept-language", "user-agent", ...KEPT_OF_THE_PAGE];

const passedOn = ({ headers }: IncomingMessage): Record<string, string> =>
  Object.fromEntries(
    PASSED.flatMap((name) => {
      const value = headers[name];
      return typeof value === "string" ? [[name, value]] : [];
    }),
  );

/** Asks Ashby at `origin` for a form's questions once, and keeps what it answered. */
async function copyForm(folder: string, { place, body }: FormRead, origin: string): Promise<Copy> {
  const { pathname } = new URL(place);
  const answer = await fetch(`${origin}${pathname}?op=ApiJobPosting`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body,
    redirect: "manual",
  });
  return keep(folder, place, answer);
}

async function keep(folder: string, address: string, answer: Response): Promise<Copy> {
  const front = {
    address,
    status: answer.status,
    type: answer.headers.get("content-type") ?? "application/octet-stream",
    location: answer.headers.get("location"),
  };
  const body = Buffer.from(await answer.arrayBuffer());
  mkdirSync(folder, { recursive: true });
  const place = placeOf(folder, address);
  writeFileSync(`${place}.body`, body);
  writeFileSync(`${place}.json`, JSON.stringify(front));
  return { ...front, body };
}

/** A key and a certificate of this run's own, which only the run's own Electron is told to take. */
function madeUpCertificate() {
  const folder = mkdtempSync(join(tmpdir(), "applycalm-certificate-"));
  const [key, cert] = [join(folder, "key.pem"), join(folder, "cert.pem")];
  try {
    // A curve's key takes no search for primes, which a busy machine can take seconds over. Its name
    // has to be in the certificate, as Chromium refuses a curve given by its numbers.
    const curve = ["ec_paramgen_curve:prime256v1", "ec_param_enc:named_curve"];
    const made = ["-newkey", "ec", ...curve.flatMap((option) => ["-pkeyopt", option])];
    const subject = ["-subj", "/CN=saved-forms.example", "-days", "2"];
    const files = ["-keyout", key, "-out", cert];
    execFileSync("openssl", ["req", "-x509", ...made, "-nodes", ...subject, ...files], {
      stdio: "pipe",
    });
    return { key: readFileSync(key), cert: readFileSync(cert) };
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

/** The kept or made-up answer to a GET of `address`, or nothing. */
async function answerTo(
  address: string,
  asked: IncomingMessage,
  { folder, from }: SavedOptions,
): Promise<Copy | undefined> {
  const madeUp = standInFor(address);
  if (madeUp !== undefined) {
    const body = Buffer.from(JSON.stringify(madeUp));
    return { address, status: 200, type: "application/json", location: null, body };
  }
  const shape = shapeAt(address);
  if (shape !== undefined) {
    const type = "text/html; charset=utf-8";
    return { address, status: 200, type, location: null, body: Buffer.from(shape) };
  }
  const kept = readCopy(folder, address);
  const origin = kept === undefined ? from?.(new URL(address)) : undefined;
  return origin === undefined
    ? kept
    : makeCopy(folder, address, { origin, headers: passedOn(asked) });
}

/** The copy of the questions `read` asks for, made now when there is none and one may be made. */
async function formCopy(
  read: FormRead | undefined,
  { folder, from }: SavedOptions,
): Promise<Copy | undefined> {
  if (read === undefined) return undefined;
  const kept = readCopy(folder, read.place);
  const origin = kept === undefined ? from?.(new URL(read.place)) : undefined;
  return origin === undefined ? kept : copyForm(folder, read, origin);
}

async function bodyOf(asked: IncomingMessage): Promise<string> {
  const parts: Buffer[] = [];
  for await (const part of asked) parts.push(Buffer.from(part));
  return Buffer.concat(parts).toString("utf8");
}

function answerWith(answer: ServerResponse, copy: Copy): void {
  answer.statusCode = copy.status;
  answer.setHeader("content-type", copy.type);
  if (copy.location !== null) answer.setHeader("location", copy.location);
  answer.end(copy.body);
}

/** Lets a form's page read its scripts and its data across its own hosts, as they let it. */
function share({ headers }: IncomingMessage, answer: ServerResponse): void {
  answer.setHeader("access-control-allow-origin", headers.origin ?? "*");
  answer.setHeader("access-control-allow-credentials", "true");
  answer.setHeader("access-control-allow-methods", "GET, POST, PUT, PATCH, DELETE");
  const asks = headers["access-control-request-headers"];
  if (asks !== undefined) answer.setHeader("access-control-allow-headers", asks);
}

interface Taken {
  readonly sent: Sent[];
  readonly stored: Sent[];
  readonly missed: string[];
}

const answerJson = (answer: ServerResponse, body: string): void =>
  answerWith(answer, {
    address: "",
    status: 200,
    type: "application/json",
    location: null,
    body: Buffer.from(body),
  });

/** Answers what the page of Ashby asks, or gives false for an application and for any other page. */
async function answeredAshby(
  given: Sent,
  answer: ServerResponse,
  { ashby, missed, stored }: Pick<Taken, "missed" | "stored"> & { ashby: AshbyServer },
  options: SavedOptions,
): Promise<boolean> {
  const { address, body } = given;
  const form = await formCopy(formReadOf(address, body), options);
  if (form !== undefined) {
    ashby.opened(form.body.toString("utf8"));
    answerWith(answer, form);
    return true;
  }
  const asked = askedOfAshby(address, body);
  if (asked === undefined) return false;
  const reply = ashby.answerTo(asked);
  if (reply !== undefined) {
    if (reply.saves) stored.push(given);
    answerJson(answer, reply.body);
    return true;
  }
  if (!isRead(asked)) return false;
  missed.push(address);
  answer.statusCode = 404;
  answer.end();
  return true;
}

export async function startSavedServer(options: SavedOptions): Promise<SavedServer> {
  const sent: Sent[] = [];
  const stored: Sent[] = [];
  const missed: string[] = [];
  const ashby = ashbyServer();
  const handle = async (asked: IncomingMessage, answer: ServerResponse) => {
    const address = `https://${asked.headers.host ?? ""}${asked.url ?? "/"}`;
    const method = asked.method ?? "GET";
    share(asked, answer);
    // The browser asks so whether it may send something, and says nothing of what it is.
    if (method === "OPTIONS") {
      answer.statusCode = 204;
      answer.end();
      return;
    }
    if (method !== "GET") {
      const given = { method, address, at: Date.now(), body: await bodyOf(asked) };
      const taking = { ashby, missed, stored };
      if (method === "POST" && (await answeredAshby(given, answer, taking, options))) return;
      const taken = storedBy(address);
      (taken === undefined ? sent : stored).push(given);
      answer.statusCode = taken?.status ?? 403;
      answer.end(taken?.body);
      return;
    }
    const copy = await answerTo(address, asked, options);
    if (copy !== undefined) return answerWith(answer, copy);
    missed.push(address);
    answer.statusCode = 404;
    answer.end();
  };
  const certificate = madeUpCertificate();
  const server = createServer(certificate, (asked, answer) => {
    handle(asked, answer).catch((cause: unknown) => {
      missed.push(`${asked.url}: ${String(cause)}`);
      answer.statusCode = 502;
      answer.end();
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const at = server.address();
  if (at === null || typeof at === "string") throw new Error("The server has no port");
  const close = () =>
    new Promise<void>((resolve) => {
      server.closeAllConnections();
      server.close(() => resolve());
    });
  return { port: at.port, certificate: certificate.cert, sent, stored, missed, close };
}
