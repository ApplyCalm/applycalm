import { ApplicationRow } from "./ApplicationRow.tsx";
import { WorkingLine } from "./WorkingLine.tsx";

interface WorkingRowProps {
  readonly of: Parameters<typeof ApplicationRow>[0]["of"];
  /** Whether the agent works on it now. */
  readonly working: boolean;
}

/** An application at work that waits for nothing. */
export function WorkingRow({ of, working }: WorkingRowProps) {
  return <ApplicationRow of={of}>{working ? <WorkingLine /> : null}</ApplicationRow>;
}
