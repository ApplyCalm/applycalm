const mode = process.argv[2];
if (mode === "0" || mode === "3") process.exit(Number(mode));
if (mode === "signal") process.stdin.resume();
else if (mode === "address") {
  process.stderr.write("DevTools listening on ws://127.0.0.1:9/dev");
  process.stdin.once("data", () => process.stderr.write("tools/browser/1\n"));
} else throw new Error("Unknown start check fixture");
