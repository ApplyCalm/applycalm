import type { SpawnSyncReturns } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { basename, dirname } from "node:path";
import * as z from "zod";
import type { AcpConnection } from "./acp.ts";

const newSession = z.object({ sessionId: z.string().min(1) });
const answer = z.object({ stopReason: z.string().min(1) });

export async function handshake(conn: AcpConnection, runDir: string) {
  try {
    const init = await conn.request("initialize", {
      protocolVersion: 1,
      clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false },
      clientInfo: { name: "applycalm-spike", version: "0.0.0" },
    });
    console.log("initialize ->", JSON.stringify(init, null, 2));
    const session = await conn.request("session/new", { cwd: runDir, mcpServers: [] });
    newSession.parse(session);
    console.log("session/new ->", JSON.stringify(session, null, 2).slice(0, 6000));
    return true;
  } catch (error) {
    process.exitCode = 1;
    console.error("FAILED:", error);
    console.error("stderr:", conn.stderr.slice(-3000));
    return false;
  }
}

export async function modelSession(conn: AcpConnection, run: string) {
  let stopReason: string | undefined;
  let sessionDelete: unknown;
  let sessionId: string | undefined;
  let failedRequest: string | undefined;
  let method = "initialize";
  try {
    await conn.request(method, {
      protocolVersion: 1,
      clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false },
      clientInfo: { name: "applycalm-real-model-probe", version: "0.0.0" },
    });
    method = "session/new";
    const session = await conn.request(method, { cwd: run, mcpServers: [] });
    sessionId = newSession.parse(session).sessionId;
    method = "session/prompt";
    const res = await conn.request(
      method,
      {
        sessionId,
        prompt: [
          {
            type: "text",
            text: 'Call the ac_ping tool with the text "hello from ApplyCalm". Then reply with what it returned, and list the exact names of every tool you can call.',
          },
        ],
      },
      180_000,
    );
    stopReason = answer.parse(res).stopReason;
  } catch (error) {
    process.exitCode = 1;
    // Keep agent diagnostics on stderr. The report needs only the failed method.
    failedRequest = method;
    console.error(
      "FAILED:",
      error instanceof Error ? error.message : error,
      "\n",
      conn.stderr.slice(-3000),
    );
  } finally {
    // The session lands in the user's own OpenCode history, even on failure.
    if (sessionId) {
      try {
        sessionDelete = await conn.request("session/delete", { sessionId }, 15_000);
      } catch (error) {
        process.exitCode = 1;
        sessionDelete = { error: String(error) };
      }
    }
    await conn.close();
  }
  return { stopReason, failedRequest, sessionDelete };
}

type Listing = Pick<SpawnSyncReturns<string>, "status" | "signal" | "stdout" | "error">;

export function processListing(result: Listing) {
  if (result.error) throw result.error;
  if (result.signal) throw new Error(`pgrep stopped on ${result.signal}`);
  if (result.status === 1) return "";
  if (result.status !== 0) throw new Error(`pgrep returned status ${result.status}`);
  return result.stdout.trim();
}

function readCalls(path: string) {
  try {
    return readFileSync(path, "utf8").trim().split("\n").filter(Boolean);
  } catch (error) {
    // The server creates the log on the first call. The folder must already exist.
    if (
      error instanceof Error &&
      "code" in error &&
      error.code === "ENOENT" &&
      !readdirSync(dirname(path)).includes(basename(path))
    )
      return [];
    throw error;
  }
}

export function callLog(path: string) {
  try {
    return { mcpCalls: readCalls(path) };
  } catch (error) {
    const code = error instanceof Error && "code" in error ? String(error.code) : "unknown";
    return { mcpCalls: null, mcpCallsError: code };
  }
}
