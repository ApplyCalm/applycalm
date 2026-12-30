/** Whether what `wait` waits for came in its time. Any other failure of the wait rises. */
export async function inTime(wait: Promise<unknown>): Promise<boolean> {
  try {
    await wait;
    return true;
  } catch (cause) {
    if (cause instanceof Error && cause.name === "TimeoutError") return false;
    throw cause;
  }
}
