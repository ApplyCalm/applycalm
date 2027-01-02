// A stand-in tool's sign-in and sign-out. It prints what the tool prints, then waits for the file
// "let-in", as the tool waits for the person to finish in the browser. It opens no page.
import { spawn, spawnSync } from "node:child_process";
import { existsSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const say = (words: string) => process.stdout.write(`${words}\n`);

// The marks a tool puts around bold words, as it does in a terminal.
const [BOLD, PLAIN] = ["\u001B[1m", "\u001B[0m"];

const PAGES: Record<string, string> = {
  antigravity: "https://accounts.google.com/o/oauth2/v2/auth?state=sample",
  grok: "https://accounts.x.ai/oauth2/device",
  kiro: "https://app.kiro.dev/signin?state=sample",
};

/** Claude Code hands the page's link to the browser program, and prints another that gives a code. */
function openClaudePage(folder: string) {
  const page = "https://claude.com/cai/oauth/authorize?redirect_uri=http%3A%2F%2Flocalhost%3A1";
  say("Opening browser to sign in…");
  spawnSync(process.env["BROWSER"] ?? "true", [page]);
  if (existsSync(join(folder, "strange-page")))
    spawnSync(process.env["BROWSER"] ?? "true", ["https://sample.example/welcome"]);
  say("If the browser didn't open, visit: https://claude.com/cai/oauth/authorize?code=true");
}

function showPage(folder: string, tool: string) {
  if (tool === "claude") return openClaudePage(folder);
  say(`To sign in, open this URL in your browser:\n\n  ${BOLD}${PAGES[tool]}${PLAIN}\n`);
  if (tool === "grok")
    say(`Then enter this code:\n\n  ${BOLD}ABCD-1234${PLAIN}\n\nWaiting for authorization...`);
  // A tool that draws a spinner while it waits prints far more than its link and code.
  if (existsSync(join(folder, "spinner"))) say("still waiting\n".repeat(8_000));
}

function until(folder: string, name: string) {
  return new Promise<void>((resolve) => {
    const file = join(folder, name);
    // A watch of the folder can miss a file made as it starts.
    const look = () => {
      if (!existsSync(file)) return;
      clearInterval(looking);
      resolve();
    };
    const looking = setInterval(look, 50);
  });
}

export async function signIn(folder: string, tool: string) {
  // A program the tool starts, as a browser helper, which must end with the tool.
  // The stand-in of Windows holds Bun, which runs the words when it is told to be Bun.
  const helper = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], {
    stdio: "ignore",
    env: { ...process.env, BUN_BE_BUN: "1" },
  });
  if (existsSync(join(folder, "stubborn"))) process.on("SIGTERM", () => {});
  writeFileSync(join(folder, "sign-in-env"), JSON.stringify(process.env));
  writeFileSync(join(folder, "sign-in-pids"), JSON.stringify([process.pid, helper.pid]));
  if (existsSync(join(folder, "refuse-sign-in"))) {
    process.stderr.write("Login failed: could not reach the server\n");
    helper.kill();
    process.exit(1);
  }
  showPage(folder, tool);
  await until(folder, "let-in");
  rmSync(join(folder, "let-in"));
  // "half-in" stands in for a tool that says it finished and still has no account.
  if (!existsSync(join(folder, "half-in")))
    for (const name of ["signed-out", `${tool}-signed-out`])
      rmSync(join(folder, name), { force: true });
  say("Signed in as sample@person.example");
  helper.kill();
  process.exit(0);
}

export async function signOut(folder: string, tool: string) {
  writeFileSync(join(folder, "sign-out-pid"), String(process.pid));
  if (existsSync(join(folder, "slow-sign-out"))) await until(folder, "sign-out-now");
  if (!existsSync(join(folder, "keep-account")))
    writeFileSync(join(folder, `${tool}-signed-out`), "");
  say("Signed out.");
}
