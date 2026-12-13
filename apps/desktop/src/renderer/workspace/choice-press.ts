/** Whether a press is on its way, kept in a ref so a second press before a render sees it. */
export interface Pressed {
  current: boolean;
}

/**
 * Sends the first press alone, as T3 Code keeps a request it answers in `respondingRequestIds`. A
 * send that goes through leaves the buttons off until the card shows the answer; one that fails
 * turns them on again for another press, and its failure still rises.
 */
export async function pressOnce(
  pressed: Pressed,
  setOff: (off: boolean) => void,
  send: () => Promise<void>,
): Promise<void> {
  if (pressed.current) return;
  pressed.current = true;
  setOff(true);
  try {
    await send();
  } catch (error) {
    pressed.current = false;
    setOff(false);
    throw error;
  }
}
