import { encode } from "uqr";

/** The clear squares a camera needs around the code, as the QR standard asks. */
const CLEAR = 4;

/** `text` as a QR code, row by row: true for a dark square. */
export const qrSquares = (text: string): readonly (readonly boolean[])[] =>
  encode(text, { ecc: "M", border: CLEAR }).data;
