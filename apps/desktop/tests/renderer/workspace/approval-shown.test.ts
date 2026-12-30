// Whether a card shows all that a yes would allow, as Allow once waits for that (ARCHITECTURE §3.3).
import assert from "node:assert/strict";
import { test } from "node:test";
import { type Judged, leavesOut, roomAt } from "../../../src/renderer/workspace/approval-shown.ts";

const LONG = "a".repeat(10_001);
const PATH = `/${"p".repeat(800)}`;
const access = [{ to: "read", path: "/notes" }, { to: "network" }] as const;
const command = { kind: "command", command: "ls", cwd: "/run", access } as const;
const server = { kind: "server", server: "notes", message: "May it?" } as const;
const step = {
  does: "type",
  field: "Email",
  about: ["Contact"],
  value: "sam@example.com",
} as const;
const proposed = { kind: "application", company: "Harbor Grid", role: "Designer" } as const;
const message: Judged = {
  kind: "message",
  to: 9,
  company: null,
  role: null,
  text: "Two months.",
};
const file = { change: "add", path: "/run/a", diff: "+a" } as const;

void test("a request a card shows whole leaves nothing out", () => {
  const short: readonly Judged[] = [
    { ...command, site: "https://example.com", reason: "a".repeat(10_000) },
    { kind: "files", changes: Array.from({ length: 200 }, () => file), reason: "To tidy" },
    { kind: "permissions", cwd: "/run", access: [...access, { to: "write", place: "temp" }] },
    { ...server, sends: "{}", toolGets: "{}" },
    { kind: "steps", steps: [step, { ...step, value: "a".repeat(10_000) }] },
    { ...proposed, link: `https://a.example/${"a".repeat(1_900)}` },
  ];
  for (const ask of short) assert.equal(leavesOut(ask, roomAt(0)), false, ask.kind);
});

void test("a cut in any part of a request leaves something out, until there is room for it", () => {
  const long: readonly Judged[] = [
    { ...command, command: LONG },
    { ...command, into: LONG },
    { ...command, site: PATH },
    { ...command, cwd: PATH },
    { ...command, access: [{ to: "write", path: PATH }] },
    { ...command, reason: LONG },
    { kind: "files", changes: Array.from({ length: 201 }, () => file) },
    { kind: "files", changes: [{ ...file, path: PATH }] },
    { kind: "files", changes: [{ ...file, movedTo: PATH }] },
    { kind: "files", changes: [{ ...file, diff: LONG }] },
    { kind: "files", changes: [file, { ...file, diff: "a".repeat(9_999) }] },
    { kind: "files", changes: [file], reason: LONG },
    { kind: "permissions", cwd: PATH, access },
    { kind: "permissions", cwd: "/run", access: Array.from({ length: 201 }, () => access[0]) },
    { kind: "permissions", cwd: "/run", access, reason: LONG },
    { ...server, server: PATH },
    { ...server, tool: PATH },
    { ...proposed, company: PATH },
    { ...proposed, role: PATH },
    { ...proposed, link: LONG },
    { ...message, text: LONG },
    { ...server, message: LONG },
    { ...server, sends: LONG },
    { ...server, toolGets: LONG },
    { kind: "steps", steps: [step, { ...step, value: LONG }] },
    { kind: "steps", steps: [{ ...step, field: PATH }] },
    { kind: "steps", steps: [{ ...step, about: ["Contact", PATH] }] },
    { kind: "steps", steps: [{ ...step, does: "choose", value: PATH }] },
    { kind: "steps", steps: Array.from({ length: 201 }, () => step) },
  ];
  for (const [index, ask] of long.entries()) {
    assert.equal(leavesOut(ask, roomAt(0)), true, `request ${index}`);
    assert.equal(leavesOut(ask, roomAt(1)), false, `request ${index} with more room`);
  }
});

void test("more named characters than a card draws leave something out, however short the text", () => {
  const ask = { ...command, command: "a\u200B".repeat(3000) };
  assert.equal(leavesOut(ask, roomAt(0)), true);
  assert.equal(leavesOut(ask, roomAt(2)), false);
});

void test("the link to the application a message is for shows its names whole, so none is left out", () => {
  assert.equal(leavesOut({ ...message, company: PATH, role: PATH }, roomAt(0)), false);
});
