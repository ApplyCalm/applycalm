// One page of a PDF as a picture, as the hidden page that draws it hands it to the main process.
import { Schema } from "effect";

const DrawnPage = Schema.Struct({
  /** How many pages the PDF has. */
  pages: Schema.Int,
  /** The picture's size in its own pixels. */
  width: Schema.Int,
  height: Schema.Int,
  /** The JPEG in base64. */
  jpeg: Schema.String,
  /** The page's text in reading order. Empty when it holds none, as a scan does. */
  text: Schema.String,
});
export type DrawnPage = typeof DrawnPage.Type;

/** What came of a drawing. `unreadable` is a file PDF.js cannot open, as one with a password. */
export const PageDrawing = Schema.Union([
  DrawnPage,
  Schema.Literals(["noPage", "unreadable"]),
  Schema.Struct({ failed: Schema.String }),
]);
export type PageDrawing = typeof PageDrawing.Type;
