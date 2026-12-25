import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { stampIn } from "../../src/main/known-stamps.ts";
import type { Settings } from "../../src/shared/settings.ts";
import { toolsOf } from "./tools-of.ts";

const home = mkdtempSync(join(tmpdir(), "known-stamps-"));
const LANGUAGE = { language: "en", appearance: "system" } as const;
const onPlatform = (platform: NodeJS.Platform, folder = home) => ({
  pathDirs: [],
  home: folder,
  appDirs: [],
  platform,
});

void test("the default Codex home is the one Codex takes, which on Windows is the profile's", () => {
  const homeOn = (platform: NodeJS.Platform, env: Record<string, string>) =>
    stampIn({
      data: home,
      settings: () => LANGUAGE,
      tools: toolsOf(env),
      searchRoots: onPlatform(platform),
    })("codex", null)?.home;
  const [work, side] = [join(home, "work"), join(home, "side")];
  mkdirSync(work);
  mkdirSync(side);
  assert.equal(homeOn("win32", { HOME: work }), homeOn("win32", { HOME: side }));
  assert.equal(homeOn("darwin", { HOME: work }), join(work, ".codex"));
  assert.equal(homeOn("win32", { CODEX_HOME: "not\\whole" }), "not\\whole");
});

void test("an answer is about the tool as the person set it up, whichever field they change", () => {
  let tools: NonNullable<Settings["tools"]> = {};
  const settings = (): Settings => ({ ...LANGUAGE, tools });
  const place = {
    data: home,
    settings,
    tools: toolsOf({ HOME: home }, settings),
    searchRoots: onPlatform("darwin"),
  };
  const stamp = () => stampIn(place)("claude", null)?.home;
  const seen = [stamp()];
  tools = { claude: { args: "--chrome" } };
  seen.push(stamp());
  const plain = { name: "ANTHROPIC_BASE_URL", sensitive: false };
  tools = { claude: { variables: [{ ...plain, value: "https://one.example.com" }] } };
  seen.push(stamp());
  tools = { claude: { variables: [{ ...plain, value: "https://two.example.com" }] } };
  seen.push(stamp());
  tools = { claude: { home: join(home, "work") } };
  seen.push(stamp());
  assert.equal(new Set(seen).size, seen.length);
  assert.equal(
    seen.some((one) => one?.includes("example.com")),
    false,
  );
  tools = {};
  assert.equal(stamp(), seen[0]);
});
