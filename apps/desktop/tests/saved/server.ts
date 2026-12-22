// Serves copies of public application forms from this computer, over https, for the scoring run of
// ENGINEERING §2.4. A resolver rule sends every host here, so a copy keeps its own address and
// nothing the run does reaches the site. The copies hold the employers' own words, so they stay
// out of the repository. Only a GET is ever passed on, and only while the copies are being made.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { createServer } from "node:https";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Schema } from "effect";
import { standInFor, storedBy } from "./stand-ins.ts";

/** What the page sent that is not a GET, such as an application. None of it left this computer. */
export interface Sent {
  readonly method: string;
  readonly address: string;
  readonly body: string;
}

export interface SavedServer {
  readonly port: number;
  /** The run's own certificate, for a caller that checks it. */
  readonly certificate: Buffer;
  readonly sent: readonly Sent[];
  /** The files the page stored before its form was sent, as both systems' pages do on a choice. */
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

const placeOf = (folder: string, address: string) =>
  join(folder, createHash("sha256").update(address).digest("hex").slice(0, 32));

/** The file that holds the body of the copy of `address`. */
export const copyPlace = (folder: string, address: string) => `${placeOf(folder, address)}.body`;

/** The copy kept of `address`, if any. */
export function readCopy(folder: string, address: string): Copy | undefined {
  const place = placeOf(folder, address);
  if (!existsSync(`${place}.json`)) return undefined;
  const front = readFront(readFileSync(`${place}.json`, "utf8"));
  return { ...front, body: readFileSync(`${place}.body`) };
}

/** Fetches `address` from `origin` once, and keeps what it answered. */
export async function makeCopy(folder: string, address: string, origin: string): Promise<Copy> {
  const { pathname, search } = new URL(address);
  const answer = await fetch(`${origin}${pathname}${search}`, { redirect: "manual" });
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
    const subject = ["-subj", "/CN=saved-forms.example", "-days", "2"];
    const files = ["-keyout", key, "-out", cert];
    execFileSync(
      "openssl",
      ["req", "-x509", "-newkey", "rsa:2048", "-nodes", ...subject, ...files],
      {
        stdio: "pipe",
      },
    );
    return { key: readFileSync(key), cert: readFileSync(cert) };
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

/** The kept or made-up answer to a GET of `address`, or nothing. */
async function answerTo(
  address: string,
  { folder, from }: SavedOptions,
): Promise<Copy | undefined> {
  const madeUp = standInFor(address);
  if (madeUp !== undefined) {
    const body = Buffer.from(JSON.stringify(madeUp));
    return { address, status: 200, type: "application/json", location: null, body };
  }
  const kept = readCopy(folder, address);
  const origin = kept === undefined ? from?.(new URL(address)) : undefined;
  return origin === undefined ? kept : makeCopy(folder, address, origin);
}

async function bodyOf(asked: IncomingMessage): Promise<string> {
  const parts: Buffer[] = [];
  for await (const part of asked) parts.push(Buffer.from(part));
  return Buffer.concat(parts).toString("utf8");
}

function answerWith(answer: ServerResponse, copy: Copy): void {
  answer.statusCode = copy.status;
  answer.setHeader("content-type", copy.type);
  // A form's page asks its scripts and its data across its own hosts.
  answer.setHeader("access-control-allow-origin", "*");
  if (copy.location !== null) answer.setHeader("location", copy.location);
  answer.end(copy.body);
}

export async function startSavedServer(options: SavedOptions): Promise<SavedServer> {
  const sent: Sent[] = [];
  const stored: Sent[] = [];
  const missed: string[] = [];
  const handle = async (asked: IncomingMessage, answer: ServerResponse) => {
    const address = `https://${asked.headers.host ?? ""}${asked.url ?? "/"}`;
    const method = asked.method ?? "GET";
    if (method !== "GET") {
      const taken = storedBy(address);
      (taken === undefined ? sent : stored).push({ method, address, body: await bodyOf(asked) });
      answer.statusCode = taken?.status ?? 403;
      answer.setHeader("access-control-allow-origin", "*");
      answer.end(taken?.body);
      return;
    }
    const copy = await answerTo(address, options);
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
