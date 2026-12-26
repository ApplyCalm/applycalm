// Wait for EOF from the test, even if the launcher has already exited.
import { connect } from "node:net";
const port = process.env["TEST_PIPE_PORT"];
if (!port) throw new Error("No test pipe to hold");
const hold = connect(Number(port), "127.0.0.1");
hold.once("connect", () => process.send?.("ready"));
hold.resume();
