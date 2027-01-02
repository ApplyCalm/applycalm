// Stands for the releases on GitHub in a test of the app's own update: a server of this computer
// that names a newest version and has its file. The file is a script in place of an app, which only
// notes that it was started, so electron-updater downloads, checks, puts in place and starts it.
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { createServer, type IncomingHttpHeaders } from "node:http";
import { homedir } from "node:os";
import { join, relative } from "node:path";

export const NEXT = "99.1.0";

/** The file by which an app of this system finds its update, and where the updater keeps one. */
function namesHere(): { readonly latest: string; readonly caches: string } {
  if (process.platform === "darwin")
    return { latest: "/latest-mac.yml", caches: join(homedir(), "Library", "Caches") };
  const arch = process.arch === "x64" ? "" : `-${process.arch}`;
  return { latest: `/latest-linux${arch}.yml`, caches: join(homedir(), ".cache") };
}

interface Site {
  /** The version the site names, or nothing while it gives no answer. */
  version: string | undefined;
  /** Whether the file is another one than the site says. */
  broken: boolean;
  /** What the site begins to answer and then says nothing more of, or the file it never begins. */
  quiet: "version" | "file" | "start" | undefined;
}

/** Writes the settings by which the app of `folder` finds the site on `port`, and gives their file. */
function feedIn(folder: string, caches: string, port: number): string {
  const cache = join(folder, "update-cache");
  mkdirSync(cache);
  const feed = join(folder, "update-feed.yml");
  writeFileSync(
    feed,
    JSON.stringify({
      provider: "generic",
      url: `http://127.0.0.1:${String(port)}`,
      // The updater keeps its downloads under the person's own cache folder unless it is led out.
      updaterCacheDirName: relative(caches, cache),
    }),
  );
  return feed;
}

/** The site, and the variables that send the app of `folder` to it. */
export async function updateSite(folder: string, version?: string) {
  const { latest, caches } = namesHere();
  const site: Site = { version, broken: false, quiet: undefined };
  const [app, started] = [join(folder, "ApplyCalm.AppImage"), join(folder, "started")];
  writeFileSync(app, "The version before");
  const next = Buffer.from(`#!/bin/sh\necho "$APPIMAGE_SILENT_INSTALL" > '${started}'\n`);
  const sha512 = createHash("sha512").update(next).digest("base64");
  const file = `ApplyCalm-${NEXT}.AppImage`;
  const heard: IncomingHttpHeaders[] = [];
  const left: string[] = [];
  const server = createServer(({ url = "", headers }, response) => {
    heard.push(headers);
    response.on("close", () => {
      if (!response.writableEnded) left.push(url);
    });
    if (site.version === undefined) {
      response.writeHead(503).end();
      return;
    }
    const names = url.startsWith(latest);
    if (site.quiet === (names ? "version" : "file")) {
      response.writeHead(200, { "content-length": next.length }).write(next.subarray(0, 5));
      return;
    }
    if (!names && site.quiet === "start") return;
    if (names) {
      const files = [{ url: file, sha512, size: next.length }];
      response.end(JSON.stringify({ version: site.version, files, path: file, sha512 }));
      return;
    }
    response.end(site.broken ? Buffer.alloc(next.length, "x") : next);
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  if (address === null || typeof address === "string") throw new Error("The site has no port");
  const feed = feedIn(folder, caches, address.port);
  return {
    site,
    heard,
    /** What the app asked for and hung up on before the answer ended. */
    left,
    started,
    cues: { APPLYCALM_UPDATE_FEED: feed, APPIMAGE: app },
    close: () => {
      server.close();
      server.closeAllConnections();
    },
  };
}
