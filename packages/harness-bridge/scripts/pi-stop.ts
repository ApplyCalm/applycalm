// The offline trial distinguishes Pi acknowledging Stop from its process simply exiting.
import { writeFileSync } from "node:fs";

interface Observer {
  on: (name: "agent_settled", record: (event: { aborted: boolean }) => void) => void;
}

export default function observe(pi: Observer) {
  pi.on("agent_settled", ({ aborted }) => {
    if (aborted) writeFileSync("aborted", "yes");
  });
}
