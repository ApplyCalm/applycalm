// Which app is in front on a Mac while a test file runs, from macOS's lsappinfo.
import { execFile, spawnSync } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

/**
 * The bundle ID in lsappinfo's answer about one app. An app with no bundle ID answers [ NULL ],
 * and one that quit after the question which app is in front answers nothing. Neither is the test
 * app, which always has its bundle ID.
 */
export function bundleIdIn(info: string): string {
  return /bundleID="([^"]*)"/.exec(info)?.[1] ?? "";
}

/** The bundle ID of the app in front, from macOS's lsappinfo, or "" for an app with none. */
export function frontBundleId(): string {
  const front = spawnSync("lsappinfo", ["front"], { encoding: "utf8" });
  const asn = front.stdout.trim();
  if (front.status !== 0 || asn === "") throw new Error(`lsappinfo front failed: ${front.stderr}`);
  const info = spawnSync("lsappinfo", ["info", "-only", "bundleid", asn], { encoding: "utf8" });
  if (info.status !== 0) throw new Error(`lsappinfo info failed: ${info.stderr}`);
  return bundleIdIn(info.stdout);
}

/** Async front-app lookup that caches the bundle ID per ASN to avoid redundant lsappinfo calls. */
export async function sampleFront(cache: { asn: string; id: string }): Promise<string> {
  const front = await execFileAsync("lsappinfo", ["front"], { encoding: "utf8" });
  const asn = front.stdout.trim();
  if (asn === "") throw new Error(`lsappinfo front returned empty ASN: ${front.stderr}`);
  if (asn === cache.asn) return cache.id;
  const info = await execFileAsync("lsappinfo", ["info", "-only", "bundleid", asn], {
    encoding: "utf8",
  });
  const id = bundleIdIn(info.stdout);
  cache.asn = asn;
  cache.id = id;
  return id;
}
