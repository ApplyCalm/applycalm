// How the picture of a page lies in its room on the screen: as wide as the room at first, and
// larger once two fingers zoomed in. Nothing here moves the page itself.
export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface Size {
  readonly width: number;
  readonly height: number;
}

/** How many times the picture is larger than the room is wide, and where its corner lies there. */
export interface Lie extends Point {
  readonly zoom: number;
}

/** Two fingers: the middle between them, and how far they are apart. */
export interface Pinch {
  readonly centre: Point;
  readonly apart: number;
}

export const WHOLE: Lie = { zoom: 1, x: 0, y: 0 };
/** Close enough to press the smallest link of a page as wide as the computer's. */
const MOST = 4;

/** How far down the room a field may lie while the person types in it, as it has a height. */
const CLEAR = 0.8;

const between = (least: number, value: number, most: number) =>
  Math.min(Math.max(value, least), most);

/** How large a pixel of the page is on the screen. */
export const scaleOf = ({ zoom }: Lie, room: Size, picture: Size): number =>
  (room.width / picture.width) * zoom;

/** `lie` with no edge of the picture inside the room, but the lower one of a low picture. */
export function within(lie: Lie, room: Size, picture: Size): Lie {
  const scale = scaleOf(lie, room, picture);
  const most = (side: number, size: number) => Math.min(0, side - size * scale);
  // Adding nothing turns a -0 into the 0 it stands for.
  return {
    zoom: lie.zoom,
    x: between(most(room.width, picture.width), lie.x, 0) + 0,
    y: between(most(room.height, picture.height), lie.y, 0) + 0,
  };
}

/** `lie` moved up or down, only as far as it must, so that `place` of the page is well in view. */
export function showing(lie: Lie, place: Point, room: Size, picture: Size): Lie {
  const at = lie.y + place.y * scaleOf(lie, room, picture);
  const clear = at >= 0 && at <= room.height * CLEAR;
  return clear ? lie : within({ ...lie, y: lie.y - at + room.height / 2 }, room, picture);
}

/** The page's own pixel under `at`, a place in the room, or nothing beside the picture. */
export function placeAt(at: Point, lie: Lie, room: Size, picture: Size): Point | undefined {
  const scale = scaleOf(lie, room, picture);
  const x = Math.floor((at.x - lie.x) / scale);
  const y = Math.floor((at.y - lie.y) / scale);
  const onPicture = x >= 0 && y >= 0 && x < picture.width && y < picture.height;
  return onPicture ? { x, y } : undefined;
}

/** Zooms from `lie` as two fingers go from `from` to `to`. What lay between them stays there. */
export function pinched(lie: Lie, from: Pinch, to: Pinch): Lie {
  const zoom = between(1, (lie.zoom * to.apart) / Math.max(from.apart, 1), MOST);
  const by = zoom / lie.zoom;
  return {
    zoom,
    x: to.centre.x - (from.centre.x - lie.x) * by,
    y: to.centre.y - (from.centre.y - lie.y) * by,
  };
}

/** Moves the picture `by` a finger's way, and gives the rest once an edge of it is reached. */
export function moved(lie: Lie, by: Point, room: Size, picture: Size) {
  const next = within({ ...lie, x: lie.x + by.x, y: lie.y + by.y }, room, picture);
  return { lie: next, rest: { x: by.x - (next.x - lie.x), y: by.y - (next.y - lie.y) } };
}
