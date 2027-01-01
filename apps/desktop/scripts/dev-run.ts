// What a dev run watches, and how it ends (dev.ts).
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { codeOfEnd } from "../src/main/limit-end.ts";

const desktop = fileURLToPath(new URL("..", import.meta.url));
const repo = join(desktop, "..", "..");

/** The folders of the main process, its workers and what it reads beside it. */
export const WATCHED = [
  ...["main", "pdf-page", "preload", "shared"].map((name) => join(desktop, "src", name)),
  join(desktop, "packaging", "tray"),
  join(repo, "playbooks"),
  ...["browser-engine", "core", "harness-bridge", "resume-engine", "server-contract"].map((name) =>
    join(repo, "packages", name, "src"),
  ),
];

/** What the dev run exits with, once its app exited with `code`, or by `signal` with none. */
export const endOf = (code: number | null, signal: NodeJS.Signals | null): number =>
  codeOfEnd(code, signal) ?? 1;
