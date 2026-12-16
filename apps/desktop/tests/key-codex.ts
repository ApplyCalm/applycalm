#!/usr/bin/env bun
// The test Codex marks a successful login in the selected home so a fresh process can read it.
import { existsSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { Schema } from "effect";

const key = "made-up-key-0001";
const home = process.env["CODEX_HOME"];
const marker = home === undefined ? undefined : join(home, "test-login");
const request = Schema.decodeUnknownSync(
  Schema.fromJsonString(
    Schema.Struct({
      id: Schema.optionalKey(Schema.Number),
      method: Schema.String,
      params: Schema.optionalKey(Schema.Unknown),
    }),
  ),
);
const takesKey = Schema.is(
  Schema.Struct({ type: Schema.Literal("apiKey"), apiKey: Schema.Literal(key) }),
);

function answer(method: string, params: unknown) {
  switch (method) {
    case "initialize":
      return {
        userAgent: "codex/0.174.0",
        codexHome: "/made-up",
        platformFamily: "unix",
        platformOs: "macos",
      };
    case "account/login/start":
      if (marker === undefined || !takesKey(params)) return undefined;
      if (JSON.stringify([process.argv, process.env]).includes(key)) return undefined;
      writeFileSync(marker, "apiKey");
      if (home !== undefined && existsSync(join(home, "lose-reply"))) {
        writeFileSync(join(home, "fail-next-read"), "");
        return undefined;
      }
      return { type: "apiKey" };
    case "account/read":
      if (home !== undefined && existsSync(join(home, "fail-next-read"))) {
        unlinkSync(join(home, "fail-next-read"));
        return undefined;
      }
      return {
        account:
          marker !== undefined && existsSync(marker)
            ? { type: readFileSync(marker, "utf8") }
            : null,
        requiresOpenaiAuth: true,
      };
    case "config/read":
      return { config: {} };
    case "model/list":
      if (home !== undefined && existsSync(join(home, "no-models"))) return undefined;
      return { data: [] };
    default:
      return undefined;
  }
}

if (process.argv[2] === "--version") console.log("codex-cli 0.174.0");
else if (process.argv[2] === "debug") console.log(JSON.stringify({ models: [] }));
else {
  for await (const line of createInterface({ input: process.stdin })) {
    const { id, method, params } = request(line);
    if (id === undefined) continue;
    const result = answer(method, params);
    // The account is on disk, but the app can still cancel before receiving the reply.
    if (
      method === "account/login/start" &&
      home !== undefined &&
      existsSync(join(home, "hold-reply"))
    )
      continue;
    const error = { code: -32600, message: JSON.stringify(params) };
    console.log(JSON.stringify(result === undefined ? { id, error } : { id, result }));
  }
}
