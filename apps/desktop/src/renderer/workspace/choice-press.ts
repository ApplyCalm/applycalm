/** Whether a press is on its way, kept in a ref so a second press before a render sees it. */
export interface Pressed {
  current: boolean;
}

/**
 * Sends the first press alone, as T3 Code keeps a request it answers in `respondingRequestIds`. A
 * send that goes through leaves the buttons off until the card shows the answer; one that
 * fails or gives "refused" turns them on again for another press, and a failure still rises.
 */
export async function pressOnce(
  pressed: Pressed,
  setOff: (off: boolean) => void,
  send: () => Promise<unknown>,
): Promise<void> {
  if (pressed.current) return;
  pressed.current = true;
  setOff(true);
  const again = () => {
    pressed.current = false;
    setOff(false);
  };
  try {
    if ((await send()) === "refused") again();
  } catch (error) {
    again();
    throw error;
  }
}
