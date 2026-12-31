// The reader must see the first part before we send the rest of the address.
process.stderr.write("DevTools listening on ws://127.0.0.1:9/devtools/browser/abc");
process.stdin.once("data", () => {
  if (process.argv[2] === "complete") process.stderr.write("-123\r\n");
  process.stdin.pause();
});
