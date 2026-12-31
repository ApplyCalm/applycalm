// Runs on this Mac all that a release needs and publishes nothing: it packs the installers of the
// three systems, starts the Mac ones here and the Linux ones in a Docker container, runs the guard
// release suite and puts the finished files in one folder (docs/RELEASING.md).
//   bun run release:check                everything, as a trial, into dist/release-trial
//   bun run release:check v0.1.0         a release, with signed Mac apps, into dist/release
//   bun run release:check linux guard    these steps alone
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { formSuites } from "./guard-suite.ts";
import { SIGNING_SECRETS, signingOf, WINDOWS_SECRETS } from "./signing.ts";
import { packagesFor } from "./start-installer.ts";

const desktop = join(dirname(fileURLToPath(import.meta.url)), "..");
const repository = join(desktop, "..", "..");
const packed = (system: string): string => join(desktop, "dist", `pack-${system}`);

/** `env` without the signing secrets, which only the build that signs with them may read. */
export const withoutSecrets = (env: NodeJS.ProcessEnv): NodeJS.ProcessEnv =>
  Object.fromEntries(Object.entries(env).filter(([name]) => !SIGNING_SECRETS.includes(name)));

/** Stops a run that holds a secret for Windows, whose installer would come out unsigned here. */
export function refuseWindowsSecrets(env: NodeJS.ProcessEnv): void {
  const held = WINDOWS_SECRETS.filter((name) => env[name]);
  if (held.length > 0)
    throw new Error(
      `A Mac cannot sign for Windows. Unset ${held.join(", ")} and use the Windows workflow (docs/RELEASING.md).`,
    );
}

/** Stops the check of a release that would hold Mac apps nobody signed. A trial may pack them. */
export function refuseUnsignedMac(tag: string | undefined, env: NodeJS.ProcessEnv): void {
  if (tag === undefined || signingOf("mac", env).signed) return;
  throw new Error(
    `The Mac apps of ${tag} would be unsigned. Set the secrets for macOS, or try the build without a tag (docs/RELEASING.md).`,
  );
}

type Extra = Readonly<{ input?: string; env?: NodeJS.ProcessEnv }>;

function run(command: string, args: readonly string[], extra: Extra = {}): void {
  const { input, env = withoutSecrets(process.env) } = extra;
  const { status, signal, error } = spawnSync(command, args, {
    cwd: repository,
    env,
    stdio: [input === undefined ? "ignore" : "pipe", "inherit", "inherit"],
    ...(input === undefined ? {} : { input }),
  });
  if (error !== undefined) throw error;
  if (status !== 0) throw new Error(`${command} ended with ${String(status ?? signal)}.`);
}

const script = (name: string, ...args: string[]) =>
  run(process.execPath, [join("apps", "desktop", "scripts", name), ...args]);

const IMAGE = "applycalm-linux-start";
// Ubuntu for Intel processors, as the packages are, with Bun, a screen and the libraries the
// AppImage expects. Chromium's sandbox refuses to start as root, so the app gets a person.
const UBUNTU = `FROM oven/bun:1.4.5@sha256:3aa040e5445efa09d75bb428a64ba50db13e2b3ac9b6b0c7f145615f62b2ee18 AS bun
FROM ubuntu:24.04@sha256:541f4bc68ba6724c7bbf055e3f8e9fd1be134f690a5521a22e7904249ed82f09
COPY --from=bun /usr/local/bin/bun /usr/local/bin/bun
RUN apt-get update && apt-get install --yes --no-install-recommends sudo xvfb xauth libgtk-3-0t64 libnss3 libasound2t64 libgbm1
RUN useradd --create-home person && echo "person ALL=(ALL) NOPASSWD: ALL" > /etc/sudoers.d/person
USER person
`;

function startOnLinux(): void {
  const platform = ["--platform", "linux/amd64"];
  run("docker", ["build", "--quiet", ...platform, "--tag", IMAGE, "-"], { input: UBUNTU });
  run("docker", [
    "run",
    "--rm",
    // xvfb-run waits for a signal that never reaches it as a container's first process.
    "--init",
    ...platform,
    "--shm-size=1g",
    // Docker's own filter refuses the namespaces Chromium builds its sandbox from.
    "--security-opt=seccomp=unconfined",
    "--env=CI=1",
    `--volume=${repository}:/work:ro`,
    "--workdir=/work",
    IMAGE,
    "xvfb-run",
    "-a",
    "bun",
    "apps/desktop/scripts/start-installer.ts",
    "apps/desktop/dist/pack-linux",
  ]);
}

function packForMac(): void {
  const build = join("apps", "desktop", "scripts", "build.ts");
  run(process.execPath, [build, "--mac"], { env: process.env });
  if (stillToOpen(["mac"], process.env).length === 0) script("start-installer.ts", packed("mac"));
}

const COMPUTERS = [
  { system: "mac", platform: "darwin", arch: "arm64" },
  { system: "linux", platform: "linux", arch: "x64" },
  { system: "win", platform: "win32", arch: "x64" },
] as const;

/** One line for each file of `folder`, as `shasum -a 256 -c` reads them. */
export function checksums(folder: string): string {
  const line = (name: string) => {
    const sum = createHash("sha256").update(readFileSync(join(folder, name)));
    return `${sum.digest("hex")}  ${name}\n`;
  };
  return readdirSync(folder).toSorted().map(line).join("");
}

/** The one of `names` by which an app of that system finds its update (electron-updater). */
export function updateFile(names: readonly string[], folder: string): string {
  const found = names.find((name) => /^latest(?:-mac|-linux)?\.yml$/u.test(name));
  if (found === undefined) throw new Error(`${folder} has no file that names the newest version.`);
  return found;
}

function collect(files: string): void {
  mkdirSync(files, { recursive: true });
  for (const computer of COMPUTERS) {
    const folder = packed(computer.system);
    const names = readdirSync(folder);
    for (const name of [...packagesFor(computer, names), updateFile(names, folder)])
      copyFileSync(join(folder, name), join(files, name));
  }
  // The photo decoder's licence asks for its source beside every copy of the app.
  script("decoder-sources.ts", files);
  writeFileSync(join(files, "SHA256SUMS.txt"), checksums(files));
}

const STEPS = {
  mac: packForMac,
  linux: () => {
    script("build.ts", "--linux");
    startOnLinux();
  },
  // Nothing on a Mac starts a Windows app, so docs/RELEASING.md says how that is checked.
  windows: () => script("build.ts", "--win"),
  guard: () => {
    script("build.ts", "--test");
    // Two files at a time, as an app that quits under load can pass the time a test gives it.
    process.env["APPLYCALM_E2E_JOBS"] ??= "2";
    // Each test then leaves a picture of its app as it ended, for whoever reads a failure.
    process.env["APPLYCALM_E2E_PICTURES"] = "1";
    script("e2e.ts", ...formSuites(join(desktop, "tests", "e2e")));
  },
} as const;

type Step = keyof typeof STEPS;
const isStep = (name: string): name is Step => Object.hasOwn(STEPS, name);
const ALL = Object.keys(STEPS).filter(isStep);

/** The steps whose app is packed here and left for a person to open. */
export const stillToOpen = (steps: readonly Step[], env: NodeJS.ProcessEnv): readonly Step[] =>
  steps.filter(
    (step) =>
      step === "windows" ||
      // A signed Mac app asks for a key in the person's own keychain and comes to the front.
      (step === "mac" && signingOf("mac", env).signed),
  );

export interface Plan {
  readonly tag: string | undefined;
  readonly steps: readonly Step[];
  /** Whether the files are put together, which only a run of every step may do. */
  readonly whole: boolean;
}

/** What the words after the command ask for: a tag, some of the steps, or nothing for all. */
export function planOf(args: readonly string[]): Plan {
  const tags = args.filter((word) => /^v\d/.test(word));
  const steps = args.filter(isStep);
  const unknown = args.find((word) => !tags.includes(word) && !isStep(word));
  if (unknown !== undefined)
    throw new Error(`The release check knows no "${unknown}". It has ${ALL.join(", ")}.`);
  if (tags.length > 1) throw new Error("A release has one tag.");
  const [tag] = tags;
  if (tag !== undefined && steps.length > 0) throw new Error("A tag needs every step.");
  return steps.length === 0
    ? { tag, steps: ALL, whole: true }
    : { tag, steps: ALL.filter((name) => steps.includes(name)), whole: false };
}

/** Answers the folder of `dist` for the finished files, or stops a run that would not sign them. */
export function begin({ tag, whole }: Plan, env: NodeJS.ProcessEnv, dist: string): string {
  const files = join(dist, tag === undefined ? "release-trial" : "release");
  // First, so a run that stops or fails leaves no older installers to be taken for its own.
  if (whole) rmSync(files, { recursive: true, force: true });
  refuseWindowsSecrets(env);
  refuseUnsignedMac(tag, env);
  return files;
}

/** Runs each of `steps`, also after one that failed, and answers the names of those that did. */
function failedOf(steps: readonly Step[]): string[] {
  return steps.filter((name) => {
    const began = Date.now();
    const minutes = () => `${((Date.now() - began) / 60_000).toFixed(1)} min`;
    try {
      STEPS[name]();
      console.log(`[passed] ${name}, ${minutes()}`);
      return false;
    } catch (error) {
      console.error(`[failed] ${name}, ${minutes()}:`, error);
      return true;
    }
  });
}

if (import.meta.main) {
  const plan = planOf(process.argv.slice(2));
  const { tag, steps, whole } = plan;
  const files = begin(plan, process.env, join(desktop, "dist"));
  if (tag !== undefined) {
    script("release-tag.ts", tag);
    run(process.execPath, ["install", "--frozen-lockfile", "--ignore-scripts"]);
  }
  const failed = failedOf(steps);
  if (failed.length > 0) throw new Error(`The release check failed in ${failed.join(", ")}.`);
  // The build took an hour from this folder, so the tag is checked again before its files count.
  if (tag !== undefined) script("release-tag.ts", tag);
  if (whole) collect(files);
  const closed = stillToOpen(steps, process.env);
  if (closed.length > 0)
    console.log(
      `Packed and not opened: ${closed.join(", ")}. docs/RELEASING.md says how to do it.`,
    );
}
