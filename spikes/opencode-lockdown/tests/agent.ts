import { createInterface } from "node:readline";

createInterface({ input: process.stdin }).once("line", () => {
  if (process.argv[2] === "exit") process.exit(23);
  process.stdout.write('{"jsonrpc":"2.0","id":1,"result":"ready"}\n');
});
