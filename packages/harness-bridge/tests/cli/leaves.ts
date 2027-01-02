// A tool that prints a turn and exits while a program it started still has its output, on Node, so
// it runs on every system. Its first word says what it prints, and the second what it leaves behind:
// a program that only "holds" the output until the test ends, or one that "writes" without a pause.
// With "stays" it gives its result and goes on until it is stopped, and with "works" it gives none.
import { spawn } from "node:child_process";
import { connect } from "node:net";

const PRINTS: Readonly<Record<string, string>> = {
  "no result": "started\nsaid\n",
  // The result has no end of line, and comes after more than a pipe and a stream hold.
  "late result": `started\nsaid\n${"0".repeat(200_000)}\nended`,
  // More than a turn keeps for an app that is busy.
  "long result": `started\nsaid\n${`${"0".repeat(999)}\n`.repeat(20_000)}ended\n`,
};
// The shorter the lines, the longer the app takes to read them, and so the more there is each time.
const MORE = "y\n".repeat(30_000);

/** Writes until nobody reads the output any more. */
const writes = (): void =>
  void process.stdout.write(MORE, (error) => (error ? process.exit() : writes()));

const [prints = "", leaves = ""] = process.argv.slice(2);
if (prints === "left") {
  if (leaves === "writes") writes();
  else connect(Number(process.env["TEST_PIPE_PORT"]), "127.0.0.1").resume();
} else if (prints === "stays" || prints === "works") {
  process.stdout.write(prints === "stays" ? "started\nended\n" : "started\nsaid\n");
  setInterval(() => undefined, 1000);
} else {
  process.stdout.write(PRINTS[prints] ?? "", () => {
    const program = spawn(process.execPath, [import.meta.filename, "left", leaves], {
      // Windows keeps a folder a program stands in, and the test removes its own.
      cwd: import.meta.dirname,
      // Windows ends what a program started with it, unless that stands on its own.
      detached: true,
      windowsHide: true,
      stdio: ["ignore", "inherit", "ignore"],
    });
    program.once("spawn", () => process.exit());
  });
}
