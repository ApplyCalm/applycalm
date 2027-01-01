// Starts the app for a command of the command line tool, as the system does for the bookmark.
import { spawn } from "node:child_process";
import { openApart } from "../windows-tools.ts";

// PowerShell takes about a second to start, and many on a busy computer.
const WITHIN_MS = 20_000;

/** The app did not start. The cause says why, in the system's own words. */
export class AppNotOpened extends Error {}

interface Opening {
  readonly program: string;
  readonly link: string;
  readonly env: NodeJS.ProcessEnv;
}

const directly = ({ program, link, env }: Opening): Promise<void> =>
  new Promise((done, fail) => {
    const started = spawn(program, [link], { detached: true, stdio: "ignore", env });
    started.once("error", (cause) => fail(new AppNotOpened(cause.message, { cause })));
    started.once("spawn", () => {
      started.unref();
      done();
    });
  });

/** Has PowerShell start the app, and says whether it did in time. A company can refuse it. */
const apart = ({ program, link, env }: Opening, timeout: number): Promise<boolean> =>
  new Promise((done) => {
    const { command, args, env: named } = openApart(env, program, link);
    const options = { stdio: "ignore", windowsHide: true, env: named, timeout } as const;
    const opener = spawn(command, args, options);
    opener.once("error", () => done(false));
    opener.once("exit", (code) => done(code === 0));
  });

/**
 * Starts the app `program` with `link`. An app that is open takes it from this second start, and
 * otherwise the started one stays open. Where PowerShell does not start it on Windows, this program
 * does, and then whoever reads what the command prints waits until the app closes.
 */
export async function openApp(
  opening: Opening,
  platform: NodeJS.Platform = process.platform,
  within = WITHIN_MS,
): Promise<void> {
  if (platform === "win32" && (await apart(opening, within))) return;
  await directly(opening);
}
